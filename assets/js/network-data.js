/* Koshal connectivity plan: today's roads, rail and airports, what is being built, and a proposed network.
 * Paths are lists of town names (from the portal's district town lists) or [lon, lat] points.
 * Status: now = in use today, build = sanctioned or under construction, plan = proposed on this portal.
 * Alignments are illustrative straight-line sketches between towns, not surveyed routes.
 * Lengths shown on the site are rough: straight-line distance between the points x 1.15 for curves.
 */
window.KoshalNet = (function () {
  var P = { // places outside the portal's town lists, [lon, lat]
    'Saraipali (CG)': [82.98, 21.33], 'Raigarh (CG)': [83.40, 21.90], 'Bagbahara (CG)': [82.40, 21.06],
    'Tileibani': [84.30, 21.62], 'Pallahara side': [85.10, 21.40], 'Angul side': [85.10, 20.84], 'Daspalla side': [84.85, 20.33],
    'Borigumma side': [82.55, 19.05], 'Ambapani': [82.62, 19.60], 'Nabarangpur side': [82.55, 19.24], 'Lahunipada': [84.95, 21.98],
    'Chakradharpur side': [85.35, 22.45], 'Bimlagarh': [85.05, 22.07], 'Barsuan side': [85.30, 22.00], 'Talcher side': [85.22, 20.95],
    'Muniguda side': [83.40, 19.55], 'Lanjigarh Road': [83.36, 19.84], 'Barbil side': [85.35, 21.95], 'Thuamul Rampur': [83.38, 19.56],
    'Jharsuguda airport': [84.072, 21.926], 'Rourkela airport': [84.81, 22.26], 'Utkela airport': [83.19, 20.09],
    'Jamadarpali': [83.93, 21.41], 'Satibhata': [83.62, 21.36], 'Gotma': [82.56, 20.84], 'Hirakhand airport': [83.30, 21.06],
    'Maneswar': [84.03, 21.46], 'Gosala': [83.90, 21.42], 'Jayantpur': [84.05, 21.53], 'Kalunga': [84.76, 22.24],
    'Badrama': [84.33, 21.58], 'Khandadhar': [85.117, 21.761], 'Vikramkhol': [83.74, 21.84], 'Pradhanpat': [84.715, 21.548],
    'Sunabeda': [82.40, 20.55], 'Patora': [82.42, 20.75], 'Phurlijharan': [83.111, 19.782], 'Karlapat': [83.13, 19.70],
    'Ranipur-Jharial': [83.00, 20.17], 'Deulajhari': [84.498, 20.745], 'Asurgarh': [83.42, 19.98], 'Nrusinghanath': [82.83, 20.93], 'Harishankar': [82.861, 20.854],
    'Ushakothi road': [84.12, 21.55]
  };
  var NH = 'nh', SX = 'sx', XW = 'xway', CO = 'corr', RG = 'ring', RU = 'rural', RL = 'rail', AIR = 'air', HUB = 'hub', HELI = 'heli';
  var items = [
    /* ---------------- roads in use today */
    { id: 'nh53', kind: NH, status: 'now', name: 'NH 53', lanes: 4, path: ['Saraipali (CG)', 'Sohela', 'Bargarh', 'Attabira', 'Sambalpur', 'Tileibani', 'Deogarh', 'Barkot', 'Pallahara side'], note: 'Raipur to Paradip. The main east–west trunk road through Bargarh, Sambalpur and Deogarh.' },
    { id: 'nh49', kind: NH, status: 'now', lanes: 2, name: 'NH 49', path: ['Raigarh (CG)', 'Belpahar', 'Jharsuguda', 'Kuchinda', 'Deogarh', 'Barkot'], note: 'Bilaspur–Raigarh to Kharagpur through Jharsuguda, Kuchinda and Deogarh.' },
    { id: 'nh55', kind: NH, status: 'now', lanes: 4, name: 'NH 55', path: ['Sambalpur', 'Maneswar', 'Rairakhol', 'Bamur', 'Boinda', 'Angul side'], note: 'Sambalpur to Cuttack through Rairakhol and Angul.' },
    { id: 'nh26', kind: NH, status: 'now', lanes: 2, name: 'NH 26', path: ['Bargarh', 'Barpali', 'Dunguripali', 'Loisinga', 'Balangir', 'Saintala', 'Titlagarh', 'Kesinga', 'Bhawanipatna', 'Junagarh', 'Ambapani', 'Borigumma side'], note: 'Bargarh to Jeypore, the north–south road of the southern districts.' },
    { id: 'nh57', kind: NH, status: 'now', lanes: 2, name: 'NH 57', path: ['Balangir', 'Sonepur', 'Boudh', 'Purunakatak', 'Daspalla side'], note: 'Balangir to Khordha through Sonepur and Boudh.' },
    { id: 'nh353', kind: NH, status: 'now', lanes: 2, name: 'NH 353', path: ['Bagbahara (CG)', 'Nuapada', 'Komna', 'Khariar'], note: 'Mahasamund–Bagbahara to Khariar through Nuapada.' },
    { id: 'nh143', kind: NH, status: 'now', lanes: 2, name: 'NH 143', path: ['Birmitrapur', 'Rourkela', 'Lahunipada', 'Barkot'], note: 'Gumla to Barkote through Birmitrapur, Rourkela and Lahunipada.' },
    { id: 'biju', kind: SX, status: 'now', lanes: 4, name: 'Biju Expressway', path: ['Rourkela', 'Rajgangpur', 'Sundargarh', 'Jharsuguda', 'Sambalpur', 'Bargarh', 'Sohela', 'Padampur', 'Paikmal', 'Nuapada', 'Komna', 'Sinapali', 'Dharamgarh', 'Ambapani'], note: 'State expressway from Rourkela to Chandili near Jagdalpur, about 650 km in all. Four lanes; the Rourkela–Sambalpur part opened in 2018.' },
    /* ---------------- roads being built */
    { id: 'sbp-ring', kind: RG, status: 'build', lanes: 4, name: 'Sambalpur outer ring road', path: ['Gosala', [83.97, 21.38], [84.03, 21.40], 'Maneswar', [84.07, 21.50], 'Jayantpur'], km: 35, note: 'Four-lane bypass from the Bargarh road near Gosala, through Gunderpur and Maneswar to NH 53 at Jayantpur. Awarded in 2026, due by March 2029.' },
    { id: 'sbp-ring-north', kind: RG, status: 'plan', phase: 1, lanes: 4, name: 'Sambalpur ring road, northern arc', path: ['Jayantpur', [84.02, 21.566], [83.965, 21.578], [83.912, 21.552], [83.878, 21.492], 'Gosala'], note: 'Proposed on this portal: closes the Sambalpur outer ring north of the city, past Hirakud and Burla, with a new Mahanadi bridge below the dam, so traffic can go right round the city in both directions.' },
    /* ---------------- proposed: six-lane grid (the portal's earlier six corridors are added from the map data) */
    { id: 'hirakud-bridge', kind: CO, status: 'plan', phase: 2, lanes: 4, name: 'Hirakud Lake bridge road', path: ['Bargarh', 'Ambabhona', [83.62, 21.70], 'Lakhanpur', 'Belpahar'], note: 'A long bridge over the Hirakud reservoir joins Bargarh’s farm belt to the Ib valley coal and power towns, cutting the detour through Sambalpur by about 60 km.' },
    { id: 'tel-valley', kind: CO, status: 'plan', phase: 2, lanes: 4, name: 'Tel valley corridor', path: ['Junagarh', 'Bhawanipatna', 'Narla', [83.70, 20.30], 'Kantamal', 'Boudh'], note: 'A direct road from Kalahandi to Boudh through Narla and Kantamal, with new bridges where it crosses rivers. Today the trip goes round through Balangir and Sonepur.' },
    { id: 'south-lateral', kind: CO, status: 'plan', phase: 1, lanes: 4, name: 'Southern lateral', path: ['Khariar', 'Belpara', 'Titlagarh', 'Kesinga'], note: 'Joins NH 353 at Khariar with NH 26 at Titlagarh and Kesinga, so Nuapada traffic reaches Kalahandi without going north.' },
    { id: 'east-spine', kind: CO, status: 'plan', phase: 2, lanes: 4, name: 'Eastern spine', path: ['Bonaigarh', 'Barkot', 'Deogarh', 'Riamal', 'Kishorenagar', 'Athmallik'], note: 'A north–south road on the eastern side, from the Sundargarh iron belt through Deogarh to the Mahanadi at Athmallik.' },
    { id: 'rvec-link', kind: CO, status: 'plan', phase: 2, lanes: 4, name: 'Kalahandi–Vizag link', path: ['Dharamgarh', [82.62, 19.42], 'Nabarangpur side'], note: 'Ties Dharamgarh to the Raipur–Visakhapatnam Economic Corridor in Nabarangpur district, giving Kalahandi a fast road to the Vizag port.' },
    { id: 'ib-valley', kind: CO, status: 'plan', phase: 1, lanes: 4, name: 'Ib valley mining road', path: ['Sundargarh', 'Hemgir', 'Lakhanpur'], note: 'A coal and power-plant road through Hemgir, keeping heavy trucks off town streets in Sundargarh and Jharsuguda.' },
    { id: 'iron-belt', kind: CO, status: 'plan', phase: 2, lanes: 4, name: 'Iron belt road', path: ['Bonaigarh', 'Tensa', 'Koira', 'Barbil side'], note: 'Koira’s iron ore mines to Bonaigarh and the Barbil side, with truck lay-bys and weighbridges.' },
    /* ---------------- proposed: ring roads */
    { id: 'hk-ring', kind: RG, status: 'plan', phase: 1, lanes: 6, name: 'Hirakhand City ring road', ring: ['Hirakhand City', 7], note: 'The capital plan’s ring road, about 44 km around the new city, with links to every expressway.' },
    { id: 'rkl-ring', kind: RG, status: 'plan', phase: 2, lanes: 4, name: 'Rourkela ring road', ring: ['Rourkela', 7.5, 10, 330], note: 'Takes steel-plant and mining trucks round the city instead of through it.' },
    { id: 'jsg-ring', kind: RG, status: 'plan', phase: 2, lanes: 4, name: 'Jharsuguda–Brajarajnagar loop', path: ['Jharsuguda', [84.06, 21.80], 'Brajarajnagar', 'Belpahar', [83.82, 21.89], [83.97, 21.92], 'Jharsuguda'], note: 'A loop through the power, aluminium and coal towns, passing the airport.' },
    { id: 'blg-ring', kind: RG, status: 'plan', phase: 1, lanes: 4, name: 'Balangir bypass', ring: ['Balangir', 4.2], note: 'About 26 km round Balangir for NH 26 and NH 57 traffic.' },
    { id: 'bwp-ring', kind: RG, status: 'plan', phase: 1, lanes: 4, name: 'Bhawanipatna bypass', ring: ['Bhawanipatna', 3.8], note: 'About 24 km round Bhawanipatna.' },
    { id: 'bgh-ring', kind: RG, status: 'plan', phase: 1, lanes: 4, name: 'Bargarh bypass', ring: ['Bargarh', 3.6], note: 'About 23 km round Bargarh, where NH 53, NH 26 and the Biju Expressway meet.' },
    /* ---------------- proposed: rural and tourism links (two lanes, all-weather) */
    { id: 'r-gandhamardan', kind: RU, status: 'plan', phase: 1, name: 'Gandhamardan temples road', path: ['Paikmal', 'Nrusinghanath', [82.78, 20.88], 'Harishankar', 'Khaprakhol'], note: 'Links Nrusinghanath and Harishankar round the foot of the hills, not over them.' },
    { id: 'r-sunabeda', kind: RU, status: 'plan', phase: 1, name: 'Sunabeda plateau road', path: ['Komna', 'Sunabeda', 'Patora'], note: 'All-weather road to the plateau villages and the Patora dam.' },
    { id: 'r-lanjigarh', kind: RU, status: 'plan', phase: 1, name: 'Lanjigarh–Thuamul Rampur road', path: ['Lanjigarh', 'Thuamul Rampur'], note: 'Year-round access to the hill blocks of Kalahandi.' },
    { id: 'r-phurli', kind: RU, status: 'plan', phase: 1, name: 'Phurlijharan–Karlapat road', path: ['Bhawanipatna', 'Phurlijharan', 'Karlapat'], note: 'Waterfall and sanctuary road south of Bhawanipatna.' },
    { id: 'r-asurgarh', kind: RU, status: 'plan', phase: 1, name: 'Asurgarh heritage link', path: ['Narla', 'Asurgarh'], note: 'Short link to the Asurgarh fort site.' },
    { id: 'r-ranipur', kind: RU, status: 'plan', phase: 1, name: 'Ranipur-Jharial link', path: ['Titlagarh', 'Ranipur-Jharial'], note: 'Better road to the Chausathi Yogini temple site.' },
    { id: 'r-vikram', kind: RU, status: 'plan', phase: 1, name: 'Vikramkhol link', path: ['Belpahar', 'Vikramkhol'], note: 'Road to the Vikramkhol rock shelter and Koilighugar falls.' },
    { id: 'r-badrama', kind: RU, status: 'plan', phase: 1, name: 'Badrama sanctuary road', path: ['Sambalpur', 'Ushakothi road', 'Badrama', 'Kuchinda'], note: 'Joins Sambalpur and Kuchinda through the Badrama sanctuary edge.' },
    { id: 'r-khandadhar', kind: RU, status: 'plan', phase: 1, name: 'Khandadhar falls road', path: ['Bonaigarh', 'Khandadhar'], note: 'Road to the Khandadhar falls.' },
    { id: 'r-pradhanpat', kind: RU, status: 'plan', phase: 1, name: 'Deogarh hills road', path: ['Deogarh', 'Pradhanpat', 'Kundheigola'], note: 'Pradhanpat falls and the Kundheigola block.' },
    { id: 'r-deulajhari', kind: RU, status: 'plan', phase: 1, name: 'Deulajhari link', path: ['Athmallik', 'Deulajhari'], note: 'Hot springs road near Athmallik.' },
    { id: 'r-harabhanga', kind: RU, status: 'plan', phase: 1, name: 'Harabhanga link', path: ['Purunakatak', 'Harabhanga', 'Thakurgarh'], note: 'Joins the Boudh hill blocks to the Athmallik side.' },
    { id: 'r-bamra', kind: RU, status: 'plan', phase: 1, name: 'Bamra–Laikera link', path: ['Laikera', 'Kuchinda', 'Bamra'], note: 'Market road across the northern Sambalpur plateau.' },
    /* ---------------- rail in use */
    { id: 'rl-hm', kind: RL, status: 'now', tracks: 3, name: 'Howrah–Mumbai main line', path: ['Chakradharpur side', 'Rourkela', 'Rajgangpur', 'Bamra', 'Jharsuguda', 'Brajarajnagar', 'Belpahar', 'Raigarh (CG)'], note: 'The busiest line in the region, with a third line on much of it.' },
    { id: 'rl-jv', kind: RL, status: 'now', tracks: 2, name: 'Jharsuguda–Titlagarh line', path: ['Jharsuguda', 'Hirakud', 'Sambalpur', 'Bargarh', 'Barpali', 'Dunguripali', 'Loisinga', 'Balangir', 'Saintala', 'Titlagarh'], note: 'Jharsuguda to Vizianagaram through Sambalpur, Bargarh and Balangir.' },
    { id: 'rl-tr', kind: RL, status: 'now', tracks: 2, name: 'Titlagarh–Raipur line', path: ['Titlagarh', 'Kantabanji', 'Nuapada', 'Khariar Road', 'Bagbahara (CG)'], note: 'Through Kantabanji and Nuapada to Raipur.' },
    { id: 'rl-tm', kind: RL, status: 'now', tracks: 2, name: 'Titlagarh–Rayagada line', path: ['Titlagarh', 'Kesinga', 'Lanjigarh Road', 'Muniguda side'], note: 'South through Kesinga towards Rayagada.' },
    { id: 'rl-lj', kind: RL, status: 'now', tracks: 1, name: 'Lanjigarh Road–Junagarh line', path: ['Lanjigarh Road', 'Bhawanipatna', 'Junagarh'], note: 'Brought rail to Bhawanipatna and Junagarh.' },
    { id: 'rl-st', kind: RL, status: 'now', tracks: 2, name: 'Sambalpur–Talcher line', path: ['Sambalpur', 'Rairakhol', 'Angul side'], note: 'Sambalpur to Angul and Talcher.' },
    { id: 'rl-bm', kind: RL, status: 'now', tracks: 1, name: 'Rourkela–Bimlagarh–Barsuan', path: ['Rourkela', 'Bimlagarh', 'Barsuan side'], note: 'Iron ore branch.' },
    { id: 'rl-kb', kind: RL, status: 'now', tracks: 1, name: 'Khurda Road–Balangir line (west part)', path: ['Balangir', 'Sonepur', 'Boudh', 'Purunakatak'], note: 'Balangir to Purunakatak is open; trains reached Sonepur in 2024 and Boudh district in 2025.' },
    /* ---------------- rail being built */
    { id: 'rb-kb', kind: RL, status: 'build', tracks: 1, name: 'Khurda Road–Balangir line (gap)', path: ['Purunakatak', 'Daspalla side'], note: 'The last gap between Purunakatak and the Daspalla side.' },
    { id: 'rb-bn', kind: RL, status: 'build', tracks: 1, name: 'Bargarh Road–Nuapada Road line', path: ['Bargarh', 'Bijepur', 'Padampur', 'Paikmal', 'Nuapada'], km: 138, note: '138 km new line with 11 new stations, sanctioned in September 2024; land being acquired.' },
    { id: 'rb-tb', kind: RL, status: 'build', tracks: 1, name: 'Talcher–Bimlagarh line', path: ['Talcher side', [85.18, 21.25], 'Barkot', 'Lahunipada', 'Bimlagarh'], note: 'Under construction; links the Talcher coalfield with the Rourkela iron belt through Deogarh district.' },
    { id: 'rb-jn', kind: RL, status: 'build', tracks: 1, name: 'Junagarh–Nabarangpur line', path: ['Junagarh', 'Dharamgarh', 'Nabarangpur side'], note: 'Under construction through Dharamgarh.' },
    /* ---------------- rail proposed */
    { id: 'rp-ms', kind: RL, status: 'plan', phase: 2, tracks: 2, name: 'Mahanadi line, Sambalpur–Sonepur', path: ['Sambalpur', 'Jujomura', 'Binika', 'Sonepur'], note: 'A direct line down the Mahanadi so Sonepur and Boudh reach Sambalpur without going through Balangir.' },
    { id: 'rp-sd', kind: RL, status: 'plan', phase: 2, tracks: 1, name: 'Sambalpur–Deogarh line', path: ['Sambalpur', 'Rengali', 'Tileibani', 'Deogarh', 'Barkot'], note: 'Deogarh town gets rail and joins the Talcher–Bimlagarh line at Barkote.' },
    { id: 'rp-ba', kind: RL, status: 'plan', phase: 3, tracks: 1, name: 'Boudh–Athmallik–Angul line', path: ['Boudh', 'Athmallik', 'Thakurgarh', 'Angul side'], note: 'Rail for Athmallik and a second route from Boudh to the coast.' },
    { id: 'rp-kb', kind: RL, status: 'plan', phase: 1, tracks: 1, name: 'Kesinga–Bhawanipatna chord', path: ['Kesinga', 'Bhawanipatna'], note: 'About 35 km chord that saves the loop through Lanjigarh Road.' },
    { id: 'rp-hk', kind: RL, status: 'plan', phase: 1, tracks: 2, name: 'Hirakhand City link', path: ['Bijepur', 'Hirakhand City', 'Dunguripali'], note: 'Puts the capital on both the Bargarh–Nuapada line and the Bargarh–Balangir line.' },
    { id: 'rp-kd', kind: RL, status: 'plan', phase: 3, tracks: 1, name: 'Khariar Road–Dharamgarh line', path: ['Khariar Road', 'Komna', 'Khariar', 'Sinapali', 'Dharamgarh'], note: 'Completes a western north–south rail spine from Bargarh to Nabarangpur.' },
    /* ---------------- airports and airstrips */
    { id: 'a-jrg', kind: AIR, status: 'now', name: 'Veer Surendra Sai Airport, Jharsuguda', at: 'Jharsuguda airport', size: 3, hdg: 60, note: 'The region’s main airport. Plan: night landing, a longer runway and an air-cargo terminal.' },
    { id: 'a-rkl', kind: AIR, status: 'now', name: 'Rourkela Airport', at: 'Rourkela airport', size: 2, note: 'Regional (UDAN) flights.' },
    { id: 'a-utk', kind: AIR, status: 'now', name: 'Utkela airstrip, Kalahandi', at: 'Utkela airport', size: 1, note: 'Licensed for small regional flights.' },
    { id: 'a-jmd', kind: AIR, status: 'build', name: 'Jamadarpali airstrip, Sambalpur', at: 'Jamadarpali', size: 1, note: 'One of four new western Odisha airstrips announced by the state in 2025.' },
    { id: 'a-stb', kind: AIR, status: 'build', name: 'Satibhata airstrip, Bargarh', at: 'Satibhata', size: 1, note: 'Announced by the state in 2025.' },
    { id: 'a-gtm', kind: AIR, status: 'build', name: 'Gotma airstrip, Nuapada', at: 'Gotma', size: 1, note: 'Announced by the state in 2025.' },
    { id: 'a-tsr', kind: AIR, status: 'build', name: 'Tusura airstrip, Balangir', at: 'Tushara', size: 1, note: 'Announced by the state in 2025.' },
    { id: 'a-hk', kind: AIR, status: 'plan', phase: 3, name: 'Hirakhand City international airport', at: 'Hirakhand airport', size: 3, note: 'From the capital plan: an international airport with an airport train to the city and the bullet train.' },
    /* ---------------- logistics parks */
    { id: 'h-jsg', kind: HUB, status: 'plan', phase: 1, name: 'Jharsuguda multimodal logistics park', at: [84.1, 21.875], note: 'Air, rail and road freight beside the airport, for aluminium, power and steel.' },
    { id: 'h-sbp', kind: HUB, status: 'plan', phase: 1, name: 'Sambalpur logistics park', at: 'Maneswar', note: 'On the outer ring road where NH 53 and NH 55 meet.' },
    { id: 'h-rkl', kind: HUB, status: 'plan', phase: 2, name: 'Rourkela freight terminal', at: 'Kalunga', note: 'Steel and iron ore, beside the main line.' },
    { id: 'h-bgh', kind: HUB, status: 'plan', phase: 1, name: 'Attabira agri and cold-chain park', at: 'Attabira', note: 'Rice, vegetables and cold storage for the Hirakud command area.' },
    { id: 'h-ksg', kind: HUB, status: 'plan', phase: 1, name: 'Kesinga agri and rail hub', at: 'Kesinga', note: 'Rice and cotton from Kalahandi, on the Titlagarh–Rayagada line.' },
    { id: 'h-ttg', kind: HUB, status: 'plan', phase: 2, name: 'Titlagarh rail freight yard', at: 'Titlagarh', note: 'Where the Raipur, Vizianagaram and Sambalpur lines meet.' },
    { id: 'h-hk', kind: HUB, status: 'plan', phase: 3, name: 'Hirakhand City freight park', at: [83.33, 21.13], note: 'Serves the capital and the grid of expressways.' },
    /* ---------------- helipads (emergency, medical, hill blocks) */
    { id: 'p-boudh', kind: HELI, status: 'plan', phase: 1, name: 'Boudh helipad', at: 'Boudh' },
    { id: 'p-athm', kind: HELI, status: 'plan', phase: 1, name: 'Athmallik helipad', at: 'Athmallik' },
    { id: 'p-deo', kind: HELI, status: 'plan', phase: 1, name: 'Deogarh helipad', at: 'Deogarh' },
    { id: 'p-snp', kind: HELI, status: 'plan', phase: 1, name: 'Sonepur helipad', at: 'Sonepur' },
    { id: 'p-pkl', kind: HELI, status: 'plan', phase: 1, name: 'Paikmal helipad', at: 'Paikmal' },
    { id: 'p-lnj', kind: HELI, status: 'plan', phase: 1, name: 'Lanjigarh helipad', at: 'Lanjigarh' },
    { id: 'p-koira', kind: HELI, status: 'plan', phase: 1, name: 'Koira helipad', at: 'Koira' },
    { id: 'p-khr', kind: HELI, status: 'plan', phase: 1, name: 'Khariar helipad', at: 'Khariar' },
    { id: 'p-kch', kind: HELI, status: 'plan', phase: 1, name: 'Kuchinda helipad', at: 'Kuchinda' }
  ];
  var phases = [
    { n: 1, years: '2027–2031', title: 'Fix the gaps', text: 'Town bypasses, the capital ring road, the southern lateral and Ib valley roads, rural and tourism links, helipads, the first logistics parks, and the short rail links to Hirakhand City and Bhawanipatna.' },
    { n: 2, years: '2031–2036', title: 'Open new directions', text: 'The Hirakud Lake bridge, the Tel valley corridor, the eastern spine, the link to the Raipur–Vizag corridor, the Mahanadi and Deogarh rail lines and the Rourkela ring road.' },
    { n: 3, years: '2036–2042', title: 'Complete the grid', text: 'The six-lane expressway grid, the bullet train, the Hirakhand City international airport, and the Athmallik and Khariar–Dharamgarh rail lines.' }
  ];
  // the portal's earlier six expressways and bullet train, with phases for the plan
  var gridPhase = { 'East\u2013west': 3, 'Northern industry': 2, 'Southern gateway': 3, 'Capital to the north': 2, 'Western markets': 3, 'River valley': 2 };
  return { P: P, items: items, phases: phases, gridPhase: gridPhase, bulletPhase: 3,
    sources: [
      ['Biju Expressway (Wikipedia)', 'https://en.wikipedia.org/wiki/Biju_Expressway'],
      ['Khurda Road–Bolangir line (Wikipedia)', 'https://en.wikipedia.org/wiki/Khurda_Road%E2%80%93Bolangir_line'],
      ['Bargarh–Nuapada rail land acquisition (OdishaBytes, Jan 2025)', 'https://odishabytes.com/land-acquisition-for-138-km-bargarh-nuapada-railway-line-in-odisha-on-track'],
      ['Western Odisha to get four new airstrips (OdishaTV, Feb 2025)', 'https://odishatv.in/news/odisha/western-odisha-to-get-4-new-airstrips-number-of-airports-to-rise-to-8-256534'],
      ['Sambalpur outer ring road (Construction World, Oct 2026)', 'https://www.constructionworld.in/transport-infrastructure/highways-and-roads-infrastructure/odishas-sambalpur-outer-ring-road-gets-march-2029-deadline/99521'],
      ['Raipur–Visakhapatnam corridor in Odisha (OdishaBytes)', 'https://odishabytes.com/odisha-to-have-highest-240-km-stretch-of-raipur-visakhapatnam-economic-corridor-in-3-states/'],
      ['National Highways 26, 49, 53, 55, 57, 143, 353 (Wikipedia)', 'https://en.wikipedia.org/wiki/National_Highway_53_(India)']
    ]
  };
})();

/* Resolve a plan item to [lon, lat] points. nodes: portal town table {name: {x, y}}. */
window.KoshalNetResolve = function (nodes) {
  var N = window.KoshalNet, P = N.P;
  function ll(p) {
    if (Array.isArray(p)) return p;
    if (P[p]) return P[p];
    var n = nodes && nodes[p];
    if (n) return [n.x / 280 + 82.25, 22.6 - n.y / 300];
    return null;
  }
  var KX = 104.1, KZ = 110.6; // km per degree at about 20.9°N
  function km(pts) { var s = 0; for (var i = 1; i < pts.length; i++) s += Math.hypot((pts[i][0] - pts[i - 1][0]) * KX, (pts[i][1] - pts[i - 1][1]) * KZ); return s; }
  function ringPts(c, r, a0, a1) { // circle (or arc, degrees clockwise from north) of radius r km
    var o = [], from = a0 == null ? 0 : a0, to = a1 == null ? 360 : a1, n = 40;
    for (var i = 0; i <= n; i++) { var a = (from + (to - from) * i / n) * Math.PI / 180; o.push([c[0] + Math.sin(a) * r / KX, c[1] + Math.cos(a) * r / KZ]); }
    return o;
  }
  return N.items.map(function (it) {
    var o = Object.assign({}, it), missing = [];
    if (it.ring) { var c = ll(it.ring[0]); o.pts = c ? ringPts(c, it.ring[1], it.ring[2], it.ring[3]) : []; }
    else if (it.path) o.pts = it.path.map(function (p) { var q = ll(p); if (!q) missing.push(p); return q; }).filter(Boolean);
    if (it.at) { o.ll = ll(it.at); if (!o.ll) missing.push(it.at); }
    if (missing.length && window.console) console.warn('KoshalNet: unknown places', it.id, missing);
    if (o.pts && o.pts.length > 1) o.km = it.km || Math.round(km(o.pts) * (it.ring ? 1 : 1.15) / 5) * 5;
    return o;
  });
};
