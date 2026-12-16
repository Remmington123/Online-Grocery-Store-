/**
 * Zimbabwe's cities and towns with well-known suburbs, used as suggestions in address forms.
 * This is reference data only: whether Groceryy delivers somewhere is decided by delivery zones.
 * Lists aren't exhaustive; customers can type any suburb, and admins can extend them.
 * Order here is the order cities appear in drop-downs.
 */
export const ZIM_PLACES: Record<string, string[]> = {
  Harare: [
    "Alexandra Park", "Arcadia", "Ardbennie", "Avondale", "Avonlea", "Belgravia", "Belvedere", "Bluff Hill", "Borrowdale",
    "Borrowdale Brooke", "Braeside", "Budiriro", "CBD", "Chisipite", "Cranborne", "Dzivarasekwa", "Eastlea", "Emerald Hill",
    "Epworth", "Glen Lorne", "Glen Norah", "Glen View", "Gun Hill", "Greendale", "Greystone Park", "Hatcliffe", "Hatfield",
    "Highfield", "Highlands", "Hillside", "Houghton Park", "Kambuzuma", "Kuwadzana", "Mabelreign", "Mabvuku", "Mandara",
    "Marimba Park", "Marlborough", "Mbare", "Meyrick Park", "Milton Park", "Mount Pleasant", "Mufakose", "Msasa", "Newlands",
    "Northwood", "Pomona", "Prospect", "Queensdale", "Rhodesville", "Ruwa", "Southerton", "St Martins", "Sunningdale",
    "Tafara", "Tynwald", "Vainona", "Warren Park", "Waterfalls", "Westgate", "Workington",
  ],
  Bulawayo: [
    "Barham Green", "Bellevue", "Bradfield", "Burnside", "CBD", "Cowdray Park", "Emakhandeni", "Entumbane", "Famona", "Fortunes Gate",
    "Hillside", "Ilanda", "Kumalo", "Lobengula", "Luveve", "Magwegwe", "Makokoba", "Malindela", "Morningside", "Mpopoma",
    "Mzilikazi", "Newton West", "Nketa", "Nkulumane", "North End", "Paddonhurst", "Parklands", "Pelandaba", "Pumula",
    "Queens Park", "Romney Park", "Sauerstown", "Suburbs", "Tshabalala", "Waterford",
  ],
  Chitungwiza: ["Seke", "St Mary's", "Zengeza 1", "Zengeza 2", "Zengeza 3", "Zengeza 4", "Zengeza 5", "Unit A", "Unit B", "Unit C", "Unit D", "Unit E", "Unit F", "Unit G", "Unit H", "Unit J", "Unit K", "Unit L", "Unit M", "Unit N", "Unit O", "Makoni"],
  Mutare: ["CBD", "Chikanga", "Dangamvura", "Fairbridge Park", "Fern Valley", "Greenside", "Hobhouse", "Morningside", "Murambi", "Palmerston", "Sakubva", "Tiger's Kloof", "Westlea", "Yeovil"],
  Gweru: ["CBD", "Ascot", "Daylesford", "Ivene", "Kopje", "Lundi Park", "Mambo", "Mkoba", "Nehosho", "Riverside", "Senga", "Southdowns", "Windsor Park", "Woodlands"],
  Epworth: ["Chinamano", "Domboramwari", "Makomo", "Overspill", "Zinyengere"],
  Kwekwe: ["CBD", "Amaveni", "Fitchlea", "Garden Park", "Mbizo", "Newtown", "Redcliff", "Russell Park"],
  Kadoma: ["CBD", "Eiffel Flats", "Rimuka", "Waverley", "Westview"],
  Masvingo: ["CBD", "Clipsham", "Eastvale", "Mucheke", "Rhodene", "Rujeko", "Target Kopje"],
  Chinhoyi: ["CBD", "Brundish", "Chikonohono", "Cold Stream", "Gadzema", "Hunyani", "Mzari", "Orange Grove"],
  Marondera: ["CBD", "Cherutombo", "Dombotombo", "Morningside", "Nyameni", "Paradise", "Rusike", "Yellow City"],
  Norton: ["CBD", "Govans", "Johannesburg", "Katanga", "Knowe", "Ngoni", "Twin Lakes"],
  Bindura: ["CBD", "Aerodrome", "Chipadze", "Chiwaridzo", "Greenhill", "Shashi View"],
  Ruwa: ["CBD", "Damofalls", "Fairview", "Riverside", "Sunway City", "Windsor Park", "Zimre Park"],
  Zvishavane: ["CBD", "Eastlea", "Highlands", "Makwasha", "Mandava", "Platinum Park"],
  "Victoria Falls": ["CBD", "Aerodrome", "Chinotimba", "Mkhosana", "Sizinda"],
  Hwange: ["Baobab", "Empumalanga", "Lwendulu", "Madumabisa", "Railton"],
  Kariba: ["Baobab Ridge", "Heights", "Mahombekombe", "Nyamhunga"],
  Beitbridge: ["CBD", "Dulivhadzimu", "Garikai", "Medium Density", "Shabwe"],
  Rusape: ["CBD", "Castleview", "Crocodile", "Magamba", "Vengere"],
};
