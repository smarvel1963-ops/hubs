// things.js - C:\MarvelApps\photohub\www\js\lib\things.js
// THE THINGS PHOTO HUB CAN SEE (0.19.0, Scott 12/12: search with plain sentences). The phone reads each photo with Google's on-phone image
// labels - about 430 plain things ("Dog", "Beach", "Receipt"). People say it in many more ways, so this is the list of what to look for:
//   say    = the words a person may type (the first one, in capitals, is what the chip says). Plurals are found by themselves.
//   labels = the reader's own labels that mean it (exact), not = labels that only look like it ("hot dog" is not a dog)
//   words  = words written IN the photo that mean it; two = at least two of these (a receipt says "total" and "tax"); many = that many words
//   pets   = the pet finder's kind; file = the file or folder name says so; vague (0.20.0) = one label alone is never sure (a cake is not always a birthday)
// WHICH = words for one kind of a thing the reader can't tell apart (it sees a car, not a Mustang). Those are only found by name: an album,
// folder, tag or the word itself written in the photo - and search says so.

const T = (say, labels, more = {}) => ({ say: say.split(',').map((s) => s.trim()), labels: labels ? labels.split(',').map((s) => s.trim()) : [], ...more });

export const THINGS = {
  // pets and animals
  dogs: T('dogs, puppy, pup, doggy, doggie', 'dog, dalmatian, basset hound, cairn terrier, cavalier, shetland sheepdog, shikoku', { not: ['hot dog'], pets: 'dog' }),
  cats: T('cats, kitten, kitty', 'cat, ragdoll, pixie bob, sphynx', { pets: 'cat' }),
  pets: T('pets, fur baby', 'pet, dog, dalmatian, basset hound, cairn terrier, cavalier, shetland sheepdog, shikoku, cat, ragdoll, pixie bob, sphynx, gerbil', { not: ['hot dog'], pets: 'all' }),
  birds: T('birds, duck, goose, penguin', 'bird, duck, penguin, waterfowl'),
  horses: T('horses, pony', 'horse, rodeo'),
  cows: T('cows, cattle, calf, bull', 'cattle, bull, herd'),
  bugs: T('bugs, insect, butterfly, bee, caterpillar', 'insect, butterfly, larva'),
  fish: T('fish', 'pomacentridae, aquarium'),
  animals: T('animals, wildlife, zoo, critter', 'bird, bear, cattle, horse, herd, duck, penguin, turtle, crocodile, seal, butterfly, insect, waterfowl, bull, dog, cat, pet, gerbil, safari', { not: ['hot dog'] }),
  // vehicles
  cars: T('cars, automobile', 'car, bumper, windshield, odometer'),
  motorcycles: T('motorcycles, motorbike', 'motorcycle'),
  bikes: T('bicycles, bike, biking, cycling', 'bicycle, cycling'),
  boats: T('boats, boating, sailboat, speedboat, kayak, canoe, sailing', 'boat, speedboat, sailboat, canoe, kayak, skiff, rowing, clipper, brig, frigate'),
  planes: T('airplanes, plane, aircraft, helicopter, jet', 'airplane, airliner, aircraft, helicopter, aviation'),
  trains: T('trains, railroad', 'train'),
  tractors: T('tractors', 'tractor'),
  vehicles: T('vehicles', 'vehicle, car, van, bus, train, tractor, motorcycle, bicycle, boat, speedboat, sailboat, airplane, airliner, aircraft, helicopter, bumper, windshield'),
  racing: T('racing, race', 'race, racing, marathon'),
  // food
  food: T('food, meal, dinner, lunch, breakfast, supper, cooking, eating, dish', 'food, meal, lunch, supper, cuisine, fast food, bento, cheeseburger, hot dog, pizza, sushi, pho, couscous, pasteles, bread, vegetable, fruit, pie, cake, cookie, gelato'),
  cake: T('cakes, cupcake', 'cake, icing'),
  dessert: T('desserts, sweets, ice cream, cookie, pie', 'cake, icing, cookie, pie, gelato'),
  pizza: T('pizza', 'pizza'),
  burgers: T('burgers, hamburger, cheeseburger', 'cheeseburger'),
  hotdogs: T('hot dogs', 'hot dog'),
  coffee: T('coffee, latte, cappuccino', 'coffee, cappuccino'),
  drinks: T('drinks, wine, beer, cocktail', 'wine, alcohol, juice, cola, coffee, cappuccino'),
  fruit: T('fruit', 'fruit'),
  vegetables: T('vegetables, veggie', 'vegetable'),
  // outdoors
  beach: T('beach, seaside, seashore, shore', 'beach'),
  ocean: T('ocean, sea, coast', 'beach, sea, ocean, reef, surfing, windsurfing'),
  lake: T('lakes, pond', 'lake'),
  river: T('rivers, creek, stream', 'river, rafting'),
  waterfall: T('waterfalls', 'waterfall'),
  mountains: T('mountains, hill', 'mountain, cliff, canyon, volcano'),
  snow: T('snow, snowy, skiing, sledding, snowboarding', 'snow, skiing, snowboarding, sledding, glacier, iceberg'),
  sunset: T('sunsets, sunrise', 'sunset'),
  sky: T('sky, clouds', 'sky'),
  stars: T('night sky, star, moon, northern lights', 'star, moon, nebula, comet, aurora'),
  rainbow: T('rainbows', 'rainbow'),
  storm: T('storms, lightning, fog, tornado', 'storm, lightning, fog'),
  flowers: T('flowers, bloom, blossom, bouquet', 'flower, petal'),
  garden: T('gardens, gardening, yard', 'garden'),
  trees: T('trees, woods, forest, jungle', 'forest, jungle, branch, twig'),
  plants: T('plants', 'plant, flora'),
  farm: T('farms, barn, ranch', 'farm, ranch, tractor, herd, cattle'),
  desert: T('deserts, dune', 'desert, dune'),
  park: T('parks, playground, picnic', 'park, playground, picnic'),
  camping: T('camping, campfire, campsite, bonfire', 'camping, bonfire'),
  fishing: T('fishing', 'fishing'),
  hiking: T('hiking, hike, backpacking', 'backpacking'),
  swimming: T('swimming, pool, snorkeling, scuba', 'swimming, pool, swimwear, snorkeling, scuba diving, underwater, wetsuit'),
  surfing: T('surfing, surfboard', 'surfing, surfboard, windsurfing'),
  nature: T('nature, scenery, landscape, outdoors', 'park, cliff, sunset, reef, cave, jungle, forest, dune, desert, glacier, flora, lake, river, plant, volcano, mountain, beach, rainbow, garden, flower, aurora, waterfall, canyon, swamp, prairie'),
  // people and good days
  selfies: T('selfies', 'selfie'),
  babies: T('babies, baby, newborn, infant', 'baby'),
  groups: T('group photos, crowd, team', 'crowd, team, crew'),
  wedding: T('weddings, bride, groom', 'bride, groom, marriage, veil, gown, tuxedo', { words: ['wedding'] }),
  graduation: T('graduation, graduate', 'graduation, mortarboard', { words: ['graduation'] }),
  birthday: T('birthdays, birthday party, birthday cake', 'cake, candle, balloon, icing', { words: ['birthday'], vague: true }),
  party: T('parties, party, celebration', 'party, balloon, fireworks, sparkler, carnival, ballroom', { vague: true }),
  concert: T('concerts, band, singer', 'concert, musician, singer'),
  dancing: T('dancing, dance, ballet', 'dance, ballroom'),
  fireworks: T('fireworks, sparkler', 'fireworks, sparkler'),
  fair: T('fair, carnival, circus, ferris wheel', 'carnival, circus, ferris wheel'),
  // papers and screens
  receipts: T('receipts', 'receipt', { words: ['receipt'], two: ['total', 'subtotal', 'tax', 'change', 'visa', 'mastercard', 'cash', 'cashier', 'debit'] }),
  documents: T('documents, paper, papers, paperwork, letter, form', 'paper, receipt, passport, newspaper, news, document', { not: ['screenshot', 'web page', 'mobile phone'], many: 40, noScreens: true }),
  screenshots: T('screenshots, screen shot, screen capture', 'screenshot, web page', { file: ['screenshot', 'screen shot', 'screen_shot'] }),
  menus: T('menus', 'menu', { words: ['menu'] }),
  ids: T('passports, id card, driver license, drivers license', 'passport', { words: ['passport', 'license'] }),
  money: T('money, cash, coin', 'money'),
  whiteboard: T('whiteboards, blackboard, chalkboard', 'whiteboard, blackboard'),
  posters: T('posters, comic', 'poster, comics'),
  // home
  kitchen: T('kitchens', 'kitchen, countertop, cookware and bakeware, sink'),
  bathroom: T('bathrooms', 'bathroom'),
  bedroom: T('bedrooms', 'bedroom, bunk bed, pillow'),
  livingroom: T('living room, couch, sofa, den', 'couch, loveseat, cushion, armrest'),
  house: T('house, home, inside, furniture, room', 'room, kitchen, bathroom, bedroom, couch, loveseat, countertop, cabinetry, stairs, chair, desk, curtain, roof', { vague: true }),
  construction: T('construction, remodel, remodeling, renovation, building project', 'construction, brick, tile, wheelbarrow'),
  // places to see
  city: T('city, downtown, skyline, skyscraper', 'skyline, skyscraper, building, tower'),
  buildings: T('buildings, tower', 'building, skyscraper, tower, castle, palace'),
  church: T('churches, cathedral, temple, mosque', 'church, cathedral, mosque, temple'),
  castle: T('castles, palace', 'castle, palace'),
  bridge: T('bridges', 'bridge'),
  lighthouse: T('lighthouses', 'lighthouse'),
  monument: T('monuments, statue, ruins, museum', 'monument, statue, ruins, museum'),
  casino: T('casinos', 'casino'),
  aquarium: T('aquariums', 'aquarium'),
  // hobbies
  music: T('music, instrument, piano, guitar', 'musical instrument, piano, musician'),
  quilting: T('quilts, quilting, knitting, crochet, sewing', 'quilting, knitting, crochet, needlework'),
  lego: T('lego, legos', 'lego'),
  sports: T('sports, game, ballgame', 'sports, soccer, rugby, softball, badminton, gymnastics, stadium, competition, running, marathon, curling, archery'),
  soccer: T('soccer', 'soccer'),
  baseball: T('baseball, softball', 'softball'),
  skateboard: T('skateboards, skateboarding', 'skateboard, skateboarder, longboard'),
  computers: T('computers, laptop', 'computer'),
  hobbies: T('hobbies, crafts', 'quilting, knitting, crochet, needlework, lego, archery, fishing, musical instrument, piano, surfing, skateboard, cycling, racing'),
};

/** One kind of a thing: found by name only (album, folder, tag, words in the photo). of = what the reader CAN see. */
const W = (of, words) => words.split(',').map((w) => [w.trim(), of]);
export const WHICH = new Map([
  ...W('cars', 'mustang, camaro, corvette, challenger, charger, chevy, chevrolet, ford, dodge, jeep, toyota, honda, nissan, tesla, bmw, mercedes, porsche, ferrari, cadillac, buick, pontiac, firebird, chevelle, silverado, tahoe, bronco, truck, pickup, pickup truck, suv, rv, camper, convertible, sedan, hot rod, classic car'),
  ...W('motorcycles', 'harley, harley davidson, ducati, kawasaki'),
  ...W('boats', 'pontoon, pontoon boat, bass boat, yacht, jet ski, ship'),
  ...W('dogs', 'poodle, labrador, lab, retriever, beagle, bulldog, chihuahua, dachshund, german shepherd, husky, yorkie, pug, rottweiler, schnauzer, collie, shih tzu, pit bull, pitbull, boxer, doodle'),
  ...W('cats', 'persian, siamese, tabby, calico, maine coon'),
  ...W('flowers', 'rose, tulip, lily, daisy, sunflower, orchid'),
]);
export const ONE_OF = { cars: ['a car', 'which car'], motorcycles: ['a motorcycle', 'which one'], boats: ['a boat', 'which boat'], dogs: ['a dog', 'what kind of dog'], cats: ['a cat', 'what kind of cat'], flowers: ['a flower', 'which flower'] };

export const COLORS = new Set(['red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'black', 'white', 'brown', 'gray', 'grey', 'silver', 'gold', 'tan']);

/** "puppies" -> "puppy", "beaches" -> "beach", "dogs" -> "dog" (one word). */
export function single(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && /(ches|shes|sses|xes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}
const singleAll = (phrase) => phrase.split(' ').map((w, i, a) => (i === a.length - 1 ? single(w) : w)).join(' ');

/** phrase (its last word made single) -> the thing's key. */
export const SAY = new Map();
for (const [key, t] of Object.entries(THINGS)) for (const s of t.say) if (!SAY.has(singleAll(s))) SAY.set(singleAll(s), key);
/** "dogs" / "hot dogs" / "living room" -> the thing, or null. */
export const thingFor = (phrase) => SAY.get(singleAll(phrase)) || null;
export const whichFor = (phrase) => WHICH.get(phrase) || WHICH.get(singleAll(phrase)) || null;
export const nameOf = (key) => { const s = THINGS[key].say[0]; return s[0].toUpperCase() + s.slice(1); };
