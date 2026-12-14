import { BadRequestException, Controller, ForbiddenException, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Query, Res, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { PrismaService } from "../prisma/prisma.service";
import { OrdersService } from "../orders/orders.service";
import { CurrentUser, type AuthUser } from "../common/request";
import { Roles } from "../auth/decorators";

// Without a "dest", Nest keeps uploads in memory (as a Buffer) so we can check them before saving.
type UploadedImage = { buffer: Buffer; size: number; originalname: string };

const MAX_BYTES = 6 * 1024 * 1024;
const KINDS = ["RECEIPT", "SUBSTITUTION", "ITEM", "PICKUP", "DELIVERY"] as const;
type Kind = (typeof KINDS)[number];

/** Identify images by their first bytes, never by the name or the browser's claimed type. */
function sniff(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

/** Local-disk storage. Replace with a cloud bucket in production by keeping the same two methods. */
@Injectable()
export class PhotoStorage {
  private readonly root = resolve(process.env.PHOTO_DIR ?? join(process.cwd(), "storage", "photos"));

  async put(key: string, data: Buffer) {
    await mkdir(this.root, { recursive: true });
    await writeFile(join(this.root, key), data, { flag: "wx" });
  }

  get(key: string) {
    if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(key)) throw new NotFoundException();
    return readFile(join(this.root, key));
  }
}

@Controller()
export class PhotosController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly storage: PhotoStorage,
  ) {}

  /**
   * Shoppers add receipt / item / swap photos; drivers add pickup / delivery photos.
   * Multipart field name: "photo". Query: kind, itemId (optional).
   */
  @Post("orders/:id/photos")
  @Roles("shopper", "driver", "admin")
  @UseInterceptors(FileInterceptor("photo", { limits: { fileSize: MAX_BYTES, files: 1 } }))
  async upload(
    @Param("id", ParseUUIDPipe) orderId: string,
    @Query("kind") kindRaw: string,
    @Query("itemId") itemId: string | undefined,
    @UploadedFile() file: UploadedImage | undefined,
    @CurrentUser() me: AuthUser,
  ) {
    const kind = kindRaw as Kind;
    if (!KINDS.includes(kind)) throw new BadRequestException("Unknown photo type");
    if (!file) throw new BadRequestException("Attach a photo");
    const type = sniff(file.buffer);
    if (!type) throw new BadRequestException("Photos must be JPEG, PNG or WebP");

    const order = await this.orders.load(orderId);
    const isAdmin = me.roles.includes("admin");
    const shopperKinds: Kind[] = ["RECEIPT", "SUBSTITUTION", "ITEM"];
    const driverKinds: Kind[] = ["PICKUP", "DELIVERY"];
    const allowed = isAdmin || (order.shopperId === me.id && shopperKinds.includes(kind)) || (order.driverId === me.id && driverKinds.includes(kind));
    if (!allowed) throw new ForbiddenException("You can't add that photo to this order.");
    if (itemId && !order.items.some((i) => i.id === itemId)) throw new BadRequestException("Unknown item");
    const count = await this.prisma.photo.count({ where: { orderId } });
    if (count >= 30) throw new BadRequestException("This order already has the maximum number of photos.");

    const key = `${randomUUID()}.${type.ext}`;
    await this.storage.put(key, file.buffer);
    const photo = await this.prisma.photo.create({
      data: { orderId, itemId: itemId ?? null, kind, uploaderId: me.id, storageKey: key, mime: type.mime, sizeBytes: file.size },
      select: { id: true, kind: true, itemId: true, createdAt: true },
    });
    return photo;
  }

  @Get("orders/:id/photos")
  async list(@Param("id", ParseUUIDPipe) orderId: string, @CurrentUser() me: AuthUser) {
    await this.orders.loadFor(me, orderId); // 404 unless allowed to see the order
    return this.prisma.photo.findMany({ where: { orderId }, orderBy: { createdAt: "asc" }, select: { id: true, kind: true, itemId: true, createdAt: true } });
  }

  @Get("photos/:id")
  async get(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser, @Res() res: Response) {
    const photo = await this.prisma.photo.findUnique({ where: { id } });
    if (!photo) throw new NotFoundException();
    await this.orders.loadFor(me, photo.orderId);
    const data = await this.storage.get(photo.storageKey);
    res.setHeader("Content-Type", photo.mime);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(data);
  }
}
