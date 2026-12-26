/* Koshal tourist places atlas: data.
 * Coordinates are decimal degrees (WGS84). Where a site's position was not
 * taken from a published source, it is marked approx:true and should be read
 * as "in this area", not as a navigation point.
 * cat: heritage | pilgrimage | nature | wildlife | city
 * model: id of a 3D model on the Landmarks page, if one exists.
 */
window.KoshalPlaces = [
  // ---------------- Sambalpur ----------------
  {id:"hirakud", name:"Hirakud Dam", or:"ହୀରାକୁଦ ବନ୍ଧ", d:"sambalpur", cat:"city", lat:21.525, lon:83.866, model:"hirakud",
    blurb:"One of the longest earthen dams in the world. The main dam runs 4.8 km across the Mahanadi between Hirakud and Burla, and with its dykes the structure stretches about 25.8 km. Two observation towers, Gandhi Minar and Jawahar Minar, look out over a reservoir of roughly 743 km² at full level.",
    tip:"Sunset from Gandhi Minar; the sluice gates are most dramatic when they open in the monsoon.", best:"Jul–Feb",
    src:"https://sambalpur.odisha.gov.in/en/tourism/tourist-places/hirakud-dam"},
  {id:"samaleswari", name:"Samaleswari Temple", or:"ସମଲେଇ ମନ୍ଦିର୍", d:"sambalpur", cat:"pilgrimage", lat:21.474, lon:83.959, model:"samaleswari",
    blurb:"The temple of Maa Samalei, the presiding goddess of Sambalpur, stands on the bank of the Mahanadi. It was built under the Chauhan king Balaram Dev in the 16th century. A covered walkway on twelve stone pillars wraps around the square sanctum, and the city's Nuakhai offering of new rice is made here.",
    tip:"Visit during Nuakhai or Navaratri to see the city at its most festive.", best:"Sep–Mar",
    src:"https://sambalpur.odisha.gov.in/en/tourism/tourist-places/samaleswari-temple"},
  {id:"huma", name:"Huma Leaning Temple", or:"ହୁମାର୍ ବକ୍ର ଦେଉଲ୍", d:"sambalpur", cat:"heritage", lat:21.2806, lon:83.9122, model:"huma",
    blurb:"About 23 km south of Sambalpur, the Bimaleswar Shiva temple at Huma leans at an angle of about 13.8°, while its smaller shrines lean in other directions. It was rebuilt under the Chauhan king Baliar Singh in the 17th century. Visitors feed the 'kudo' fish in the Mahanadi below, which by local custom are never caught.",
    tip:"A Shivaratri fair is held at the foot of the temple every year.", best:"Oct–Mar",
    src:"https://sambalpur.odisha.gov.in/en/tourism/tourist-places/huma-leaning-temple-lord-shiva"},
  {id:"ushakothi", name:"Badrama (Ushakothi) Sanctuary", or:"ଉଷାକୋଠି", d:"sambalpur", cat:"wildlife", lat:21.58, lon:84.33, approx:true,
    blurb:"Dry deciduous forest north-east of Sambalpur, known for elephants, gaur and leopard. Watchtowers near waterholes are the traditional places to wait for animals at dusk.",
    tip:"Entry and timings are set by the forest department; check before you go.", best:"Nov–Apr"},
  {id:"cattle-island", name:"Cattle Island", or:"ଗାଏ ଦ୍ୱୀପ", d:"sambalpur", cat:"nature", lat:21.67, lon:83.72, approx:true,
    blurb:"A hilltop that became an island when the Hirakud reservoir filled. Cattle left behind by displaced villages went wild, and their mostly white descendants still roam it. It lies near Kumarbandh at a far corner of the reservoir and is reached by boat.",
    tip:"Go with a local boat operator; there are no facilities on the island.", best:"Nov–Feb"},
  {id:"chiplima", name:"Chiplima and Ghanteswari", or:"ଚିପିଲିମା", d:"sambalpur", cat:"pilgrimage", lat:21.355, lon:83.905, approx:true,
    blurb:"Downstream of Hirakud, the Chiplima power house uses a natural fall in the Mahanadi. Nearby, on the river bank, the Ghanteswari temple is hung with thousands of bells offered by devotees.",
    tip:"Combine with Huma on the same road south of Sambalpur.", best:"Oct–Mar"},

  // ---------------- Bargarh ----------------
  {id:"debrigarh", name:"Debrigarh Wildlife Sanctuary", or:"ଦେବ୍ରିଗଡ଼", d:"bargarh", cat:"wildlife", lat:21.557, lon:83.646,
    blurb:"About 347 km² of forest on the western shore of the Hirakud reservoir. Chital, sambar, gaur, wild boar, leopard and sloth bear live here, and migratory birds gather on the water in winter.",
    tip:"Winter mornings for birds on the reservoir edge.", best:"Nov–Mar",
    src:"https://en.wikipedia.org/wiki/Debrigarh_Wildlife_Sanctuary"},
  {id:"nrusinghanath", name:"Nrusinghanath Temple", or:"ନୃସିଂହନାଥ", d:"bargarh", cat:"pilgrimage", lat:20.93, lon:82.83, approx:true,
    blurb:"At the northern foot of the Gandhamardan hills near Paikmal, the shrine of Nrusinghanath is the start of a trail of streams, pools and small shrines that climbs into the hills. Harishankar lies on the other side of the same range.",
    tip:"Wear grippy shoes for the stream trail above the temple.", best:"Aug–Feb"},
  {id:"bargarh-dhanu", name:"Dhanu Jatra, Bargarh", or:"ଧନୁଯାତ୍ରା", d:"bargarh", cat:"city", lat:21.333, lon:83.619,
    blurb:"Each winter Bargarh becomes Mathura and nearby Ambapali becomes Gopapur for an open-air retelling of the story of Krishna and Kansa that spreads across the town's streets, squares and the Jira river.",
    tip:"Held around the Pausha month (Dec–Jan); dates change every year.", best:"Dec–Jan"},
  {id:"barpali", name:"Barpali weaving villages", or:"ବରପାଲି", d:"bargarh", cat:"city", lat:21.19, lon:83.58,
    blurb:"Home town of the poet Gangadhar Meher and a centre of Sambalpuri ikat. In weaving households the yarn is tied and dyed before it reaches the loom, so the pattern appears as the cloth is woven.",
    tip:"Ask before photographing inside homes and workshops.", best:"Oct–Mar"},

  // ---------------- Jharsuguda ----------------
  {id:"koilighugar", name:"Koilighugar Falls", or:"କୋଇଲିଘୁଗର୍", d:"jharsuguda", cat:"nature", lat:21.80, lon:83.74, approx:true,
    blurb:"The Ahiraj stream drops about 60 m over broken rock into a wooded pool near Lakhanpur. A shrine stands beside the falls.",
    tip:"Best after the monsoon, when the flow is strong.", best:"Aug–Dec"},
  {id:"vikramkhol", name:"Vikramkhol rock shelter", or:"ବିକ୍ରମଖୋଲ୍", d:"jharsuguda", cat:"heritage", lat:21.84, lon:83.74, approx:true,
    blurb:"A rock shelter about 12 km from Belpahar with ancient painted and incised signs. Scholars have proposed very early dates for the marks, though the dating is still debated.",
    tip:"The site is protected; do not touch the inscribed surface.", best:"Oct–Feb"},

  // ---------------- Sundargarh ----------------
  {id:"khandadhar", name:"Khandadhar Falls", or:"ଖଣ୍ଡଧାର", d:"sundargarh", cat:"nature", lat:21.7613, lon:85.1172,
    blurb:"Odisha's highest waterfall. The Korapani stream falls about 244 m from a forested ridge near Bonaigarh, roughly 104 km from Rourkela.",
    tip:"A steep path leads down to the viewpoint; allow time to climb back.", best:"Aug–Jan",
    src:"https://en.wikipedia.org/wiki/Khandadhar_Falls_(Sundargarh)"},
  {id:"vedvyas", name:"Vedvyas", or:"ବେଦବ୍ୟାସ", d:"sundargarh", cat:"pilgrimage", lat:22.235, lon:84.84, approx:true,
    blurb:"At the edge of Rourkela, the Sankh and South Koel rivers meet and become the Brahmani. Temples and a large Shivaratri fair mark the confluence.",
    tip:"Pair with a visit to Rourkela's hockey stadium.", best:"Oct–Mar"},
  {id:"rourkela", name:"Rourkela", or:"ରାଉରକେଲା", d:"sundargarh", cat:"city", lat:22.25, lon:84.88,
    blurb:"A planned steel city in the hills, and a hockey city: Birsa Munda Hockey Stadium hosted matches in the 2023 Men's Hockey World Cup.",
    tip:"Good base for Vedvyas, Mandira Dam and Khandadhar.", best:"Oct–Mar"},
  {id:"mandira", name:"Mandira Dam", or:"ମନ୍ଦିରା ବନ୍ଧ", d:"sundargarh", cat:"nature", lat:22.29, lon:84.62, approx:true,
    blurb:"A reservoir on the Sankh river near Kansbahal, built to supply water to the Rourkela steel plant. Its wooded shoreline is a popular picnic spot in winter.",
    tip:"Winter picnics; check local access before boating.", best:"Nov–Feb"},

  // ---------------- Deogarh ----------------
  {id:"pradhanpat", name:"Pradhanpat Falls", or:"ପ୍ରଧାନପାଟ୍", d:"deogarh", cat:"nature", lat:21.548, lon:84.715, approx:true,
    blurb:"A waterfall that tumbles down a forested rock face just outside Deogarh town, once the capital of the former princely state of Bamra.",
    tip:"Short walk from town; the falls are fullest in Aug–Oct.", best:"Jul–Dec"},
  {id:"deogarh-jagannath", name:"Deogarh Jagannath Temple", or:"ଦେବଗଡ଼ ଜଗନ୍ନାଥ", d:"deogarh", cat:"pilgrimage", lat:21.537, lon:84.733, approx:true,
    blurb:"A temple of the old Bamra royal town. Deogarh was also an early centre of printing in the region, with a press set up under the Bamra court.",
    tip:"Combine with Pradhanpat on the same morning.", best:"Oct–Mar",
    src:"https://debagada.odisha.gov.in/en/tourism/tourist-places/sri-jagannath-temple-deogarh"},

  // ---------------- Subarnapur ----------------
  {id:"lankeswari", name:"Lankeswari Temple, Sonepur", or:"ଲଙ୍କେଶ୍ୱରୀ", d:"subarnapur", cat:"pilgrimage", lat:20.8493, lon:83.9143,
    blurb:"A shrine of the goddess Lankeswari that stands within the Mahanadi itself at Sonepur, near where the Tel joins the river.",
    tip:"The river level decides how close you can get; ask locally.", best:"Nov–Mar",
    src:"https://subarnapur.odisha.gov.in/en/tourism/tourist-places/lankeswari-temple"},
  {id:"sonepur-temples", name:"Sonepur temple town", or:"ସୋନପୁର୍", d:"subarnapur", cat:"heritage", lat:20.835, lon:83.915,
    blurb:"Known as the temple town of western Odisha. The Subarnameru temple, said to have given Subarnapur its name, and the Rameswar temple at the Tel–Mahanadi confluence are among many shrines here, along with a strong weaving tradition.",
    tip:"Walk the riverfront in the late afternoon.", best:"Oct–Mar",
    src:"https://subarnapur.odisha.gov.in/en/tourism/tourist-places"},
  {id:"khaliapali", name:"Bhima Bhoi Samadhi Pitha", or:"ଖଲିଆପାଲି", d:"subarnapur", cat:"pilgrimage", lat:20.99, lon:83.66, approx:true,
    blurb:"At Khaliapali, about 30 km from Sonepur, the samadhi of the Mahima poet-saint Bhima Bhoi draws followers of the Mahima Dharma tradition.",
    tip:"Respect the quiet, devotional character of the site.", best:"Oct–Mar",
    src:"https://subarnapur.odisha.gov.in/en/tourism/tourist-places/bhima-bhoi-samadhi-pitha-khaliapali"},

  // ---------------- Boudh ----------------
  {id:"rameswara-boudh", name:"Rameswara temples, Boudh", or:"ରାମେଶ୍ୱର୍ ମନ୍ଦିର୍", d:"boudh", cat:"heritage", lat:20.836, lon:84.316, model:"boudh",
    blurb:"A group of red sandstone Shiva temples on the right bank of the Mahanadi. Several shrines in the compound are built on a star-shaped plan made by turning one square through 45° over another, a rare form in Odisha, and are dated to around the 9th–10th centuries.",
    tip:"Look at the bases: the star outline is clearest at plinth level.", best:"Oct–Mar",
    src:"https://boudh.odisha.gov.in/en/tourism/tourist-places/rameswara-temple"},
  {id:"jogindra-villa", name:"Jogindra Villa Palace", or:"ଯୋଗୀନ୍ଦ୍ର ଭିଲା", d:"boudh", cat:"heritage", lat:20.838, lon:84.325, approx:true,
    blurb:"The old palace of the Boudh rulers, overlooking the Mahanadi in Boudh town.",
    tip:"Pair with the Rameswara temples, a short walk away.", best:"Oct–Mar",
    src:"https://boudh.odisha.gov.in/en/tourism/tourist-places/jogindra-villa-palace"},

  // ---------------- Athmallik ----------------
  {id:"deulajhari", name:"Deulajhari hot springs", or:"ଦେଉଳଝରି", d:"athmallik", cat:"nature", lat:20.7446, lon:84.4977,
    blurb:"Around two dozen warm springs, between about 40 and 60 °C, rise beside the Siddheswar Shiva temple outside Athmallik, surrounded by a grove of screw pine.",
    tip:"Winter mornings, when steam rises from the pools.", best:"Nov–Feb",
    src:"https://en.wikipedia.org/wiki/Deulajhari"},
  {id:"athmallik-river", name:"Athmallik riverbank", or:"ଆଠମଲ୍ଲିକ", d:"athmallik", cat:"nature", lat:20.72, lon:84.53,
    blurb:"The town stands on the north bank of the Mahanadi. Downstream the river enters the forested gorge country of the Satkosia landscape.",
    tip:"Sandbars appear in the dry season; ideal for evening walks.", best:"Nov–Mar"},

  // ---------------- Balangir ----------------
  {id:"ranipur-jharial", name:"Ranipur-Jharial", or:"ରାଣୀପୁର ଝରିଆଲ", d:"balangir", cat:"heritage", lat:20.17, lon:83.00, approx:true, model:"yogini",
    blurb:"About 104 km south-west of Balangir, a rocky site with some fifty temples. It holds a roofless circular temple to the 64 yoginis, about 15 m across, and the Indralath, said to be the tallest brick temple in Odisha.",
    tip:"Mundpadar, about 4 km away, is the nearest bus stop.", best:"Oct–Feb",
    src:"https://balangir.odisha.gov.in/en/tourism/tourist-places/ranipur-jharial"},
  {id:"harishankar", name:"Harishankar Temple", or:"ହରିଶଙ୍କର", d:"balangir", cat:"pilgrimage", lat:20.8544, lon:82.8606,
    blurb:"On the southern slope of the Gandhamardan hills, a temple to Vishnu and Shiva together. A stream runs over a granite bed beside it, forming pools and small falls.",
    tip:"Nrusinghanath is on the opposite side of the same hills.", best:"Aug–Feb",
    src:"https://balangir.odisha.gov.in/en/tourism/tourist-places/harishankar"},
  {id:"patnagarh", name:"Patnagarh", or:"ପାଟଣାଗଡ଼", d:"balangir", cat:"heritage", lat:20.71, lon:83.13,
    blurb:"Once the seat of the Patna kingdom, on the western road from Balangir. The Pataneswari and Someswar temples recall its history.",
    tip:"Half a day from Balangir.", best:"Oct–Mar"},

  // ---------------- Nuapada ----------------
  {id:"sunabeda", name:"Sunabeda plateau", or:"ସୁନାବେଡ଼ା", d:"nuapada", cat:"wildlife", lat:20.55, lon:82.40, approx:true,
    blurb:"A high plateau along the Chhattisgarh border with forest, grassland, gorges and waterfalls. The sanctuary supports a wide range of wildlife; entry is controlled by the forest department.",
    tip:"Permits and local guides are required.", best:"Nov–Mar"},
  {id:"patora", name:"Patora and Upper Jonk", or:"ପାତୋରା", d:"nuapada", cat:"nature", lat:20.75, lon:82.42, approx:true,
    blurb:"The Upper Jonk reservoir spreads across the valley west of Nuapada. Hills ring the water, and the area is a quiet base on the way to Sunabeda.",
    tip:"Sunrise over the reservoir.", best:"Nov–Feb"},
  {id:"saliha", name:"Saliha memorial", or:"ସାଲିହା", d:"nuapada", cat:"heritage", lat:20.69, lon:82.62, approx:true,
    blurb:"A memorial to the satyagraha at Saliha on 30 September 1930, when police opened fire on the villagers who had gathered here.",
    tip:"Check with the district for commemorations on 30 September.", best:"Oct–Mar",
    src:"https://nuapada.odisha.gov.in/en/tourism/tourist-places/saliha"},

  // ---------------- Kalahandi ----------------
  {id:"phurlijharan", name:"Phurlijharan", or:"ଫୁର୍ଲିଝରଣ", d:"kalahandi", cat:"nature", lat:19.7815, lon:83.1111,
    blurb:"A perennial waterfall about 15 m high on the Sagada river, 15 km from Bhawanipatna. Its spray often throws a rainbow on sunny afternoons.",
    tip:"Afternoon light for the rainbow.", best:"Aug–Feb",
    src:"https://en.wikipedia.org/wiki/Phurlijharan"},
  {id:"manikeswari", name:"Manikeswari Temple, Bhawanipatna", or:"ମାଣିକେଶ୍ୱରୀ", d:"kalahandi", cat:"pilgrimage", lat:19.906, lon:83.166, approx:true,
    blurb:"The temple of the goddess Manikeswari is at the heart of Bhawanipatna. Its Chhatar Jatra procession is one of the district's best-known festivals.",
    tip:"Chhatar Jatra falls in the Ashwina month (Sep–Oct).", best:"Sep–Mar"},
  {id:"junagarh", name:"Junagarh fort and temples", or:"ଜୁନାଗଡ଼", d:"kalahandi", cat:"heritage", lat:19.86, lon:82.93,
    blurb:"The old capital of Kalahandi state, 26 km from Bhawanipatna, with a fort, temples and memorial sati pillars.",
    tip:"Combine with Belkhandi on a loop through the Tel valley.", best:"Oct–Mar"},
  {id:"belkhandi", name:"Belkhandi", or:"ବେଲଖଣ୍ଡି", d:"kalahandi", cat:"heritage", lat:20.23, lon:83.28, approx:true,
    blurb:"A temple site where the Tel and Uttei rivers meet, about 67 km from Bhawanipatna. Excavated ruins dated to around the 12th century are shown in a small museum.",
    tip:"Close to Kesinga.", best:"Oct–Mar"},
  {id:"rabandhara", name:"Rabandhara", or:"ରବନ୍ଧରା", d:"kalahandi", cat:"nature", lat:19.95, lon:83.25, approx:true,
    blurb:"A waterfall in a mountain gorge about 13 km from Bhawanipatna, reached by a rough road through forest.",
    tip:"Go with someone who knows the road after rain.", best:"Aug–Jan"},
  {id:"karlapat", name:"Karlapat Sanctuary", or:"କାର୍ଲାପାଟ", d:"kalahandi", cat:"wildlife", lat:19.70, lon:83.13, approx:true,
    blurb:"Forested slopes of the Eastern Ghats south of Bhawanipatna, with the Khandual waterfall near Karlapat village.",
    tip:"Check forest access rules before visiting.", best:"Nov–Mar"},
  {id:"asurgarh", name:"Asurgarh", or:"ଅସୁରଗଡ଼", d:"kalahandi", cat:"heritage", lat:19.98, lon:83.42, approx:true,
    blurb:"An early fortified settlement near Narla, with earthen ramparts beside a large tank. It is one of the oldest town sites known in the Tel valley.",
    tip:"About 5 km from Narla.", best:"Oct–Mar"}
];

window.KoshalPlaceCats = {
  heritage:  {en:"Heritage",   or:"ପୁର୍‌ନା କୀର୍ତ୍ତି", color:"#a8562a"},
  pilgrimage:{en:"Pilgrimage", or:"ଦେବସ୍ଥାନ",       color:"#936319"},
  nature:    {en:"Nature",     or:"ନଏଦ୍ ଆର୍ ଝରନ୍", color:"#1f7a6d"},
  wildlife:  {en:"Wildlife",   or:"ବନ୍ ଆର୍ ଜୀବ୍",   color:"#4c7a2a"},
  city:      {en:"Towns & works", or:"ସହର୍ ଆର୍ କାମ୍", color:"#3a5a86"}
};
