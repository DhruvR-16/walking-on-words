// The rules of the crossing. No drawing in here, so Node can test it.
// The sea is a row of columns. Each typed letter fills one column, and a space fills one too.
(function (root) {
  const TALL = 'bdfhklt', HANG = 'gjpqy';
  const shape = ch => (TALL.includes(ch) ? 'tall' : HANG.includes(ch) ? 'hang' : 'small');

  // Good plain words, used for suggestions. Any dictionary word can be typed.
  const COMMON = `a i am an as at be by do go he if in is it me my no of on or so to up us we
all and any are arm art ask ate bad bag bar bay bed bee big bit boy bus but buy can cap car cat cow cry cup cut day did dig dog dry ear eat egg end eye fan far fat few fig fin fly fog for fox fun gap get got had ham has hat hay hen her hid him his hit hop hot how ice ill ink its jam jar jaw joy key kid kit law lay leg let lid lie lip log low mad man map may men mix mud net new nor not now oak oar odd off oil old one our out owl own pan paw pay pea pen pet pie pig pin pot put ran rat raw red rib rob row rug run sad sat saw say sea see set she shy sip six sky son sow sun tap tea ten the tie tin tip toe too top toy try two use van vat was wax way web wet who why win won yes yet you zoo
able aunt away baby back ball band bath bear bell bird blue boat body bone book both bowl calm came camp cave city clay coal coat cold come cook cool corn crow dark deep deer down drum duck dusk dust each east even ever face fall farm fast fear fern find fire fish flag foam fold folk foot ford free frog from full gate give glow goat gold good grey gull half hand happy hard harp have hawk head hear help here hide high hill hold home hope horn hour jump just keep kelp kept kind king kite knot know lake lamb lamp land last late lazy leaf left less life lift like line lion long look lost loud love luck made make many mast mile milk mine moon more moss most moth much must name near neck need nest next nice nine none noon nose oats once only open oven over pack page park path pond pony pool pour pull pump push quay quit quiet rain rare read reef rest rice ride ring road rock roof room root rope rose rush safe sail salt same sand save seal seed ship shoe shop shut side silk sing sink slow snow soap soft some song soon soup star stay stir stop such surf swan swim tail take tall tell than that them then they thin this tide time tiny toad told took town tree true tune turn twig undo upon very vine wait wake walk wall want warm wash wave weed well went west what when wide wild wind wing wise with wolf wood wool word yard year young your
above after again alone along amber anchor angry apple april asleep autumn beach begin behind below berry better between beyond bottle bottom branch bread breath bridge bright brother brown build butter button candle careful castle cherry chimney circle clever cliff climb cloud coast copper cotton cousin crown curly dance daylight dream drift early earth empty enough evening every feather fiddle field fifty finger first flight float floor flower follow forest forgot found friend frosty funny garden gentle giant ginger giraffe glass golden goose grandpa green ground harbour hazel heavy hello holiday honey horse house hungry hurry island jelly journey juggle july jungle kettle kitchen knight ladder laugh lemon letter light little lonely lovely lucky magpie maple marble maybe meadow merry middle midnight money monkey morning mother mountain music needle never night noisy north ocean olive onion orange other otter oyster paper parrot peach pebble people pepper petal pillow pirate plenty pocket puppy purple puzzle quick rabbit ragged river rocky round sailor salty season secret seven shadow sheep shell shine shore silver simple singing sister sleepy sleeping slowly small smoke snail south spoon spring squid stone storm story strong sugar summer supper table thank their there thick thing think thirsty three thunder tiger today together tomorrow travel tulip turtle twenty under until upside valley velvet village violet voice walnut water weather whale wheat where whisper whistle white window winter wonder yellow yesterday`.split(/\s+/);

  // Everyday words the old dictionary has never heard of.
  const MODERN = `ok okay email emails online internet laptop laptops phone phones app apps wifi website websites blog blogs video videos movie movies tv selfie selfies emoji burger burgers taco tacos sushi pasta pizzas robots teen teens teenager yoga ninja ninjas zombie zombies karaoke latte espresso smoothie smoothies jeans sneakers hoodie skateboard keyboard keyboards software hardware password passwords computer computers printer offline login screenshot playlist podcast podcasts gamer gamers gaming babysitter weekend weekends motel nightclub jacuzzi spaghetti lasagna hummus tofu bagel bagels cupcake cupcakes popcorn doughnut donut donuts ketchup mayo kiwi kiwis astronaut astronauts spacecraft spaceship spaceships rocketship laser lasers radar helicopter helicopters jet jets airport airports moped scooter scooters snorkel scuba disco reggae hey wow yay yeah yep nope gonna wanna mom moms mum mums dad dads grandma grandmas grandkid grandkids kids guys everyone everybody someone anybody boyfriend girlfriend ago children mice geese feet teeth women box boxes blew woken awoken began held heard overheard misheard paid repaid knives selves scarves dwarves became forgave forgiven overcame overtook foresaw outran cafe cafes salsa nacho nachos cookie cookies ramen yogurt mozzarella fridge teddy motorbike rugby snowman santa ufo colour colours favourite favour centre theatre neighbour neighbours honour humour rumour rumours armour odour parlour vapour behaviour jewellery english spanish french monday tuesday friday saturday sunday january february october december christmas london bro hiya oops haha uh hmm psst zap vroom meow oink googled database download downloads username keyword info`.split(/\s+/);

  // The old dictionary lists "walk" but not "walked", so accept ordinary endings on a known word.
  function isWord(dict, w) {
    if (w.length === 1) return w === 'a' || w === 'i' || w === 'o';
    if (dict.has(w)) return true;
    const known = b => b.length > 1 && dict.has(b);
    const stem = b => known(b) || known(b + 'e') || (/(.)\1$/.test(b) && known(b.slice(0, -1)));
    const cut = end => (w.endsWith(end) ? w.slice(0, -end.length) : '');
    if (cut('s') && !w.endsWith('ss') && known(cut('s'))) return true;
    if (cut('es') && known(cut('es'))) return true;
    for (const end of ['ies', 'ied', 'ier', 'iest', 'ily']) if (cut(end) && known(cut(end) + 'y')) return true;
    for (const end of ['ed', 'ing', 'er', 'est', 'ers', 'ings']) if (cut(end).length > 1 && stem(cut(end))) return true;
    return !!cut('ly') && known(cut('ly'));
  }

  function random(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // pace: columns the tide swallows each second. 0 means it never comes in.
  const PLAN = [
    { name: 'Harbour steps', length: 24, kinds: ['bell'], pace: 0, tip: 'Bells hang high. Land a tall letter under one to ring it. The number says which letter of your next word will reach it.' },
    { name: 'Fishing grounds', length: 30, kinds: ['bell', 'fish', 'fish'], pace: 0, tip: 'Fish swim low. A letter that hangs down, like g or y, hooks them.' },
    { name: 'First tide', length: 34, kinds: ['bell', 'fish'], pace: 0.45, tip: 'Now the tide follows you and takes your words. Every bell and fish pushes it back.' },
    { name: 'Low cloud', length: 38, kinds: ['bell', 'bell', 'fish', 'cloud'], pace: 0.5, tip: 'Storm clouds strike tall letters. Pass under them with small or hanging ones, or leave a space.' },
    { name: 'Jelly season', length: 42, kinds: ['bell', 'fish', 'fish', 'jelly', 'jelly'], pace: 0.55, tip: 'Jellyfish sting letters that hang down. Keep your feet up.' },
    { name: 'Ringing strait', length: 46, kinds: ['bell', 'bell', 'bell', 'fish', 'jelly'], pace: 0.65, tip: 'Mostly bells. Listen to what you play.' },
    { name: 'Thunder alley', length: 50, kinds: ['bell', 'fish', 'cloud', 'cloud', 'jelly'], pace: 0.7, tip: 'Weather from here to the far shore.' },
    { name: 'The long quiet', length: 58, kinds: ['bell', 'fish', 'cloud', 'jelly'], pace: 0.8, tip: 'A long way over. Short words are for steering, long words are for distance.' },
  ];
  function plan(n) {
    if (n < PLAN.length) return PLAN[n];
    const k = n - PLAN.length + 1;
    return { name: 'Open sea ' + k, length: 60, kinds: ['bell', 'bell', 'fish', 'fish', 'cloud', 'jelly'], pace: Math.min(1.5, 0.8 + k * 0.06), tip: 'Open sea. The tide is a little quicker each time.' };
  }
  function level(n) {
    const p = plan(n), rnd = random(n * 7919 + 17);
    const sky = Array(p.length).fill(null), sea = Array(p.length).fill(null);
    let bag = [], col = 2 + Math.floor(rnd() * 2);
    while (col < p.length - 1) {
      if (!bag.length) bag = [...p.kinds];
      const kind = bag.splice(Math.floor(rnd() * bag.length), 1)[0];
      if (kind === 'cloud') {
        const wide = 2 + Math.floor(rnd() * 2);
        for (let i = 0; i < wide && col < p.length - 1; i++) sky[col++] = 'cloud';
        col--;
      } else (kind === 'bell' ? sky : sea)[col] = kind;
      col += 3 + Math.floor(rnd() * 3);
    }
    const count = (row, kind) => row.filter(x => x === kind).length;
    return { n, ...p, sky, sea, bells: count(sky, 'bell'), fish: count(sea, 'fish') };
  }

  const start = n => ({ level: level(n), len: 0, words: [], bells: 0, fish: 0, strikes: 0, front: -8 });

  // What happens when this letter lands in this column.
  function touch(lv, ch, col) {
    const s = shape(ch), up = lv.sky[col], down = lv.sea[col];
    if (s === 'tall' && up) return up;
    if (s === 'hang' && down) return down;
    return null;
  }

  // Lays a word. Returns { error } or { letters:[{ ch, col, hit }] }.
  function lay(run, word, dict) {
    if (!isWord(dict, word)) return { error: 'unknown' };
    if (run.words.includes(word)) return { error: 'used' };
    const letters = [...word].map((ch, i) => ({ ch, col: run.len + i, hit: touch(run.level, ch, run.len + i) }));
    let shift = 0;
    for (const { hit } of letters) {
      if (hit === 'bell') { run.bells++; shift -= 2; }
      if (hit === 'fish') { run.fish++; shift -= 2; }
      if (hit === 'cloud' || hit === 'jelly') { run.strikes++; shift += 3; }
    }
    // A strike brings the tide closer but never drowns you outright.
    run.front = shift > 0 ? Math.max(run.front, Math.min(run.front + shift, run.len - 2)) : run.front + shift;
    run.words.push(word);
    run.len += word.length + 1;
    return { letters };
  }
  const bridged = run => run.len >= run.level.length;
  function tick(run, dt) {
    if (run.words.length && !bridged(run)) run.front += run.level.pace * dt;
  }

  // The listed word whose shape best fits what comes next.
  function suggest(run, rnd = Math.random) {
    let best = null, top = -Infinity;
    for (const w of COMMON) {
      if (run.words.includes(w)) continue;
      let score = rnd() * 0.3 + w.length * 0.04;
      for (let i = 0; i < w.length; i++) {
        const col = run.len + i, hit = touch(run.level, w[i], col);
        if (hit === 'bell' || hit === 'fish') score += 1;
        else if (hit) score -= 2;
        else if (run.level.sky[col] === 'bell' || run.level.sea[col] === 'fish') score -= 1;
      }
      const gap = run.len + w.length;
      if (run.level.sky[gap] === 'bell' || run.level.sea[gap] === 'fish') score -= 1;
      if (score > top) { top = score; best = w; }
    }
    return best;
  }

  const api = { TALL, HANG, COMMON, MODERN, PLAN, shape, isWord, level, start, touch, lay, tick, bridged, suggest, random };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Rules = api;
})(this);
