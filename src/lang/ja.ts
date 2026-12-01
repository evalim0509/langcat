import type { LanguagePack, Word } from './types';

// Beginner Japanese: kana only, with spaces between words (like children's
// books), Hepburn romaji and plain English.

const W = (id: string, text: string, romaji: string, en: string, place: Word['place']): Word => ({ id, text, romaji, en, place });

const words: Word[] = [
  // café
  W('kafe', 'カフェ', 'kafe', 'café', 'cafe'),
  W('koohii', 'コーヒー', 'kōhī', 'coffee', 'cafe'),
  W('koucha', 'こうちゃ', 'kōcha', 'black tea', 'cafe'),
  W('keeki', 'ケーキ', 'kēki', 'cake', 'cafe'),
  W('coffeeCup', 'コーヒーカップ', 'kōhī kappu', 'coffee cup', 'cafe'),
  W('koppu', 'コップ', 'koppu', 'glass', 'cafe'),
  W('satou', 'さとう', 'satō', 'sugar', 'cafe'),
  W('menyu', 'メニュー', 'menyū', 'menu', 'cafe'),
  W('hotto', 'ホット', 'hotto', 'hot (drink)', 'cafe'),
  W('aisu', 'アイス', 'aisu', 'iced', 'cafe'),
  W('hitotsu', 'ひとつ', 'hitotsu', 'one (thing)', 'cafe'),
  W('kauntaa', 'カウンター', 'kauntā', 'counter', 'cafe'),
  W('uekibachi', 'うえきばち', 'uekibachi', 'plant pot', 'cafe'),
  W('hon', 'ほん', 'hon', 'book', 'cafe'),
  W('hana', 'はな', 'hana', 'flower', 'cafe'),
  W('omatase', 'おまたせしました', 'omatase shimashita', 'sorry to keep you waiting', 'cafe'),
  W('gochisousama', 'ごちそうさま でした', 'gochisōsama deshita', 'thank you for the meal', 'cafe'),
  // konbini
  W('konbini', 'コンビニ', 'konbini', 'convenience store', 'konbini'),
  W('onigiri', 'おにぎり', 'onigiri', 'rice ball', 'konbini'),
  W('bentou', 'おべんとう', 'obentō', 'bento box', 'konbini'),
  W('ocha', 'おちゃ', 'ocha', 'green tea', 'konbini'),
  W('juusu', 'ジュース', 'jūsu', 'juice', 'konbini'),
  W('mizu', 'みず', 'mizu', 'water', 'konbini'),
  W('pan', 'パン', 'pan', 'bread', 'konbini'),
  W('okashi', 'おかし', 'okashi', 'snacks, sweets', 'konbini'),
  W('kago', 'かご', 'kago', 'basket', 'konbini'),
  W('fukuro', 'ふくろ', 'fukuro', 'bag', 'konbini'),
  W('atatamemasuka', 'あたためますか', 'atatamemasu ka', 'shall I heat it up?', 'konbini'),
  W('kore', 'これ', 'kore', 'this', 'konbini'),
  W('daijoubu', 'だいじょうぶ', 'daijōbu', "it's okay, I'm fine", 'konbini'),
  // park
  W('kouen', 'こうえん', 'kōen', 'park', 'park'),
  W('booru', 'ボール', 'bōru', 'ball', 'park'),
  W('benchi', 'ベンチ', 'benchi', 'bench', 'park'),
  W('sakura', 'さくら', 'sakura', 'cherry blossom', 'park'),
  W('hato', 'はと', 'hato', 'pigeon', 'park'),
  W('shinbun', 'しんぶん', 'shinbun', 'newspaper', 'park'),
  W('jouro', 'じょうろ', 'jōro', 'watering can', 'park'),
  W('eki', 'えき', 'eki', 'station', 'park'),
  W('doko', 'どこ', 'doko', 'where', 'park'),
  W('michi', 'みち', 'michi', 'road, way', 'park'),
  W('massugu', 'まっすぐ', 'massugu', 'straight ahead', 'park'),
  W('migi', 'みぎ', 'migi', 'right', 'park'),
  W('hidari', 'ひだり', 'hidari', 'left', 'park'),
  W('asoko', 'あそこ', 'asoko', 'over there', 'park'),
  W('sumimasen', 'すみません', 'sumimasen', 'excuse me', 'park'),
  W('kiwotsukete', 'きを つけて', 'ki o tsukete', 'take care', 'park'),
  // town
  W('tomare', 'とまれ', 'tomare', 'stop (road sign)', 'town'),
  W('jidouhanbaiki', 'じどうはんばいき', 'jidō hanbaiki', 'vending machine', 'town'),
  // about the cat
  W('neko', 'ねこ', 'neko', 'cat', 'cat'),
  W('kawaii', 'かわいい', 'kawaii', 'cute', 'cat'),
  W('nyaa', 'にゃー', 'nyā', 'meow', 'cat'),
  W('oide', 'おいで', 'oide', 'come here', 'cat'),
  W('iiko', 'いいこ', 'ii ko', 'good kitty', 'cat'),
  W('fuwafuwa', 'ふわふわ', 'fuwafuwa', 'fluffy', 'cat'),
  W('abunai', 'あぶない', 'abunai', 'dangerous', 'cat'),
  W('dame', 'だめ', 'dame', 'not allowed, no', 'cat'),
  W('hayai', 'はやい', 'hayai', 'fast', 'cat'),
  W('onaka', 'おなか', 'onaka', 'tummy', 'cat'),
  W('ochita', 'おちた', 'ochita', 'it fell', 'cat'),
  // everyday phrases
  W('irasshaimase', 'いらっしゃいませ', 'irasshaimase', 'welcome (shop greeting)', 'phrase'),
  W('kudasai', 'ください', 'kudasai', 'please (give me)', 'phrase'),
  W('onegaishimasu', 'おねがいします', 'onegaishimasu', 'please', 'phrase'),
  W('arigatou', 'ありがとう', 'arigatō', 'thank you', 'phrase'),
  W('hai', 'はい', 'hai', 'yes / here you are', 'phrase'),
  W('iie', 'いいえ', 'iie', 'no', 'phrase'),
  W('desu', 'です', 'desu', 'is / am / are', 'phrase'),
  W('en', 'えん', 'en', 'yen', 'phrase'),
];

export const JA: LanguagePack = {
  id: 'ja',
  name: '日本語',
  nameEn: 'Japanese',
  townName: 'ひだまり ちょう',
  townNameEn: 'Hidamari Town',
  voiceLang: 'ja-JP',
  words,
  conversations: {
    cafe_coffee: {
      id: 'cafe_coffee', place: 'cafe', lines: [
        { who: 'staff', text: 'いらっしゃいませ！', romaji: 'irasshaimase!', en: 'Welcome!', words: ['irasshaimase'], gesture: 'bow' },
        { who: 'customer', text: 'コーヒー を ひとつ ください。', romaji: 'kōhī o hitotsu kudasai.', en: 'One coffee, please.', words: ['koohii', 'hitotsu', 'kudasai'] },
        { who: 'staff', text: 'ホット です か？ アイス です か？', romaji: 'hotto desu ka? aisu desu ka?', en: 'Hot or iced?', words: ['hotto', 'aisu', 'desu'] },
        { who: 'customer', text: 'ホット で おねがいします。', romaji: 'hotto de onegaishimasu.', en: 'Hot, please.', words: ['hotto', 'onegaishimasu'] },
        { who: 'staff', text: 'よんひゃく えん です。', romaji: 'yonhyaku en desu.', en: "That's 400 yen.", words: ['en', 'desu'] },
        { who: 'customer', text: 'はい。', romaji: 'hai.', en: 'Here you are.', words: ['hai'], gesture: 'pay' },
        { who: 'staff', text: 'ありがとうございます。しょうしょう おまち ください。', romaji: 'arigatō gozaimasu. shōshō omachi kudasai.', en: 'Thank you. Please wait a moment.', words: ['arigatou', 'kudasai'], gesture: 'bow' },
      ],
    },
    cafe_cake: {
      id: 'cafe_cake', place: 'cafe', lines: [
        { who: 'staff', text: 'いらっしゃいませ！', romaji: 'irasshaimase!', en: 'Welcome!', words: ['irasshaimase'], gesture: 'bow' },
        { who: 'customer', text: 'こうちゃ と ケーキ を ください。', romaji: 'kōcha to kēki o kudasai.', en: 'Tea and cake, please.', words: ['koucha', 'keeki', 'kudasai'] },
        { who: 'staff', text: 'チーズケーキ で いい です か？', romaji: 'chīzu kēki de ii desu ka?', en: 'Is cheesecake okay?', words: ['keeki', 'desu'] },
        { who: 'customer', text: 'はい、おねがいします。', romaji: 'hai, onegaishimasu.', en: 'Yes, please.', words: ['hai', 'onegaishimasu'] },
        { who: 'staff', text: 'ぜんぶ で はっぴゃく えん です。', romaji: 'zenbu de happyaku en desu.', en: "That's 800 yen altogether.", words: ['en', 'desu'] },
        { who: 'customer', text: 'はい。', romaji: 'hai.', en: 'Here you are.', words: ['hai'], gesture: 'pay' },
        { who: 'staff', text: 'ありがとうございます！', romaji: 'arigatō gozaimasu!', en: 'Thank you very much!', words: ['arigatou'], gesture: 'bow' },
      ],
    },
    cafe_serve: {
      id: 'cafe_serve', place: 'cafe', lines: [
        { who: 'staff', text: 'おまたせしました。どうぞ。', romaji: 'omatase shimashita. dōzo.', en: 'Sorry to keep you waiting. Here you go.', words: ['omatase'], gesture: 'give' },
        { who: 'customer', text: 'ありがとう！', romaji: 'arigatō!', en: 'Thanks!', words: ['arigatou'], gesture: 'nod' },
      ],
    },
    cafe_bye: {
      id: 'cafe_bye', place: 'cafe', lines: [
        { who: 'customer', text: 'ごちそうさま でした！', romaji: 'gochisōsama deshita!', en: 'Thank you for the meal!', words: ['gochisousama'], gesture: 'wave' },
        { who: 'staff', text: 'ありがとうございました！ また どうぞ。', romaji: 'arigatō gozaimashita! mata dōzo.', en: 'Thank you! Please come again.', words: ['arigatou'], gesture: 'bow' },
      ],
    },
    konbini_bento: {
      id: 'konbini_bento', place: 'konbini', lines: [
        { who: 'customer', text: 'これ ください。', romaji: 'kore kudasai.', en: 'This, please.', words: ['kore', 'kudasai'], gesture: 'give' },
        { who: 'staff', text: 'おべんとう、あたためますか？', romaji: 'obentō, atatamemasu ka?', en: 'Shall I heat up the bento?', words: ['bentou', 'atatamemasuka'] },
        { who: 'customer', text: 'はい、おねがいします。', romaji: 'hai, onegaishimasu.', en: 'Yes, please.', words: ['hai', 'onegaishimasu'] },
        { who: 'staff', text: 'ふくろ は いりますか？', romaji: 'fukuro wa irimasu ka?', en: 'Do you need a bag?', words: ['fukuro'] },
        { who: 'customer', text: 'いいえ、だいじょうぶ です。', romaji: 'iie, daijōbu desu.', en: "No, I'm fine.", words: ['iie', 'daijoubu', 'desu'] },
        { who: 'staff', text: 'ごひゃく えん です。', romaji: 'gohyaku en desu.', en: "That's 500 yen.", words: ['en', 'desu'] },
        { who: 'customer', text: 'はい。', romaji: 'hai.', en: 'Here you are.', words: ['hai'], gesture: 'pay' },
        { who: 'staff', text: 'ありがとうございました！', romaji: 'arigatō gozaimashita!', en: 'Thank you very much!', words: ['arigatou'], gesture: 'bow' },
      ],
    },
    konbini_onigiri: {
      id: 'konbini_onigiri', place: 'konbini', lines: [
        { who: 'customer', text: 'おにぎり と おちゃ を ください。', romaji: 'onigiri to ocha o kudasai.', en: 'A rice ball and green tea, please.', words: ['onigiri', 'ocha', 'kudasai'] },
        { who: 'staff', text: 'ふくろ は いりますか？', romaji: 'fukuro wa irimasu ka?', en: 'Do you need a bag?', words: ['fukuro'] },
        { who: 'customer', text: 'はい、おねがいします。', romaji: 'hai, onegaishimasu.', en: 'Yes, please.', words: ['hai', 'onegaishimasu'] },
        { who: 'staff', text: 'にひゃく ごじゅう えん です。', romaji: 'nihyaku gojū en desu.', en: "That's 250 yen.", words: ['en', 'desu'] },
        { who: 'customer', text: 'はい。', romaji: 'hai.', en: 'Here you are.', words: ['hai'], gesture: 'pay' },
        { who: 'staff', text: 'ありがとうございました！', romaji: 'arigatō gozaimashita!', en: 'Thank you very much!', words: ['arigatou'], gesture: 'bow' },
      ],
    },
    park_eki: {
      id: 'park_eki', place: 'park', lines: [
        { who: 'tourist', text: 'すみません。えき は どこ です か？', romaji: 'sumimasen. eki wa doko desu ka?', en: 'Excuse me. Where is the station?', words: ['sumimasen', 'eki', 'doko', 'desu'] },
        { who: 'local', text: 'えき です か？ この みち を まっすぐ いって、みぎ です。', romaji: 'eki desu ka? kono michi o massugu itte, migi desu.', en: 'The station? Go straight down this road. It is on the right.', words: ['eki', 'michi', 'massugu', 'migi'], gesture: 'point' },
        { who: 'tourist', text: 'まっすぐ、みぎ… ありがとうございます！', romaji: 'massugu, migi… arigatō gozaimasu!', en: 'Straight, then right… Thank you!', words: ['massugu', 'migi', 'arigatou'], gesture: 'bow' },
        { who: 'local', text: 'いえいえ。きを つけて。', romaji: 'ie ie. ki o tsukete.', en: 'Not at all. Take care.', words: ['kiwotsukete'], gesture: 'wave' },
      ],
    },
    park_konbini: {
      id: 'park_konbini', place: 'park', lines: [
        { who: 'tourist', text: 'すみません。コンビニ は どこ です か？', romaji: 'sumimasen. konbini wa doko desu ka?', en: 'Excuse me. Where is a convenience store?', words: ['sumimasen', 'konbini', 'doko'] },
        { who: 'local', text: 'コンビニ？ あそこ です。ひだり に あります。', romaji: 'konbini? asoko desu. hidari ni arimasu.', en: "A konbini? It's over there, on the left.", words: ['konbini', 'asoko', 'hidari'], gesture: 'point' },
        { who: 'tourist', text: 'あ、あそこ です ね。ありがとうございます！', romaji: 'a, asoko desu ne. arigatō gozaimasu!', en: 'Ah, over there. Thank you!', words: ['asoko', 'arigatou'], gesture: 'bow' },
        { who: 'local', text: 'どういたしまして。', romaji: 'dō itashimashite.', en: "You're welcome.", gesture: 'nod' },
      ],
    },
  },
  reactions: {
    seeCat: [
      { text: 'あ、ねこ だ！', romaji: 'a, neko da!', en: 'Oh, a cat!', words: ['neko'] },
      { text: 'かわいい！', romaji: 'kawaii!', en: 'So cute!', words: ['kawaii'] },
      { text: 'ねこちゃん、おいで。', romaji: 'neko-chan, oide.', en: 'Here, kitty kitty.', words: ['neko', 'oide'] },
    ],
    meow: [
      { text: 'にゃー？ どうした の？', romaji: 'nyā? dō shita no?', en: "Meow? What's up?", words: ['nyaa'] },
      { text: 'おなか すいた の？', romaji: 'onaka suita no?', en: 'Are you hungry?', words: ['onaka'] },
    ],
    pet: [
      { text: 'いいこ いいこ。', romaji: 'ii ko, ii ko.', en: 'Good kitty, good kitty.', words: ['iiko'] },
      { text: 'ふわふわ だ ね。', romaji: 'fuwafuwa da ne.', en: "You're so fluffy.", words: ['fuwafuwa'] },
    ],
    counterCafe: [{ text: 'こら！ カウンター に のっちゃ だめ！', romaji: 'kora! kauntā ni noccha dame!', en: 'Hey! No cats on the counter!', words: ['kauntaa', 'dame'] }],
    shelf: [{ text: 'あぶない よ！', romaji: 'abunai yo!', en: "Careful, that's dangerous!", words: ['abunai'] }],
    roll: [{ text: 'ゴロゴロ してる！ かわいい！', romaji: 'gorogoro shiteru! kawaii!', en: "It's rolling around! So cute!", words: ['kawaii'] }],
    fast: [{ text: 'はやい！', romaji: 'hayai!', en: 'So fast!', words: ['hayai'] }],
    kidBall: [
      { text: 'ボール、いくよー！', romaji: 'bōru, iku yō!', en: 'Here comes the ball!', words: ['booru'] },
      { text: 'えい！', romaji: 'ei!', en: 'Hiyah!' },
    ],
    ballTaken: [{ text: 'あ！ ぼく の ボール！', romaji: 'a! boku no bōru!', en: 'Hey! My ball!', words: ['booru'] }],
    pigeons: [{ text: 'はと が いっぱい だ ね。', romaji: 'hato ga ippai da ne.', en: 'So many pigeons.', words: ['hato'] }],
    greet: [{ text: 'いらっしゃいませー！', romaji: 'irasshaimasē!', en: 'Welcome!', words: ['irasshaimase'] }],
    reading: [{ text: 'ふむふむ…', romaji: 'fumu fumu…', en: 'Hmm, hmm… (reading)' }],
  },
  knocked: [
    { text: 'あっ、{obj}！', romaji: 'a, {romaji}!', en: 'Oh no, the {en}!' },
    { text: '{obj} が おちた！', romaji: '{romaji} ga ochita!', en: 'The {en} fell!', words: ['ochita'] },
  ],
  places: {
    cafe: { text: 'カフェ ひだまり', romaji: 'kafe hidamari', en: 'Café Hidamari' },
    konbini: { text: 'まねきマート', romaji: 'maneki māto', en: 'Maneki Mart · convenience store' },
    park: { text: 'ひだまり こうえん', romaji: 'hidamari kōen', en: 'Hidamari Park' },
    street: { text: 'ひだまり ちょう', romaji: 'hidamari chō', en: 'Hidamari Town' },
  },
  goals: [
    { id: 'order', text: 'カフェ で ちゅうもん を きこう', romaji: 'kafe de chūmon o kikō', en: 'Listen to someone order at the café' },
    { id: 'atatame', text: '「あたためますか」 を きこう', romaji: '"atatamemasu ka" o kikō', en: 'Hear the konbini clerk offer to heat food' },
    { id: 'directions', text: 'みち を きく ひと を みつけよう', romaji: 'michi o kiku hito o mitsukeyō', en: 'Find someone asking for directions in the park' },
    { id: 'counter', text: 'カウンター に のろう', romaji: 'kauntā ni norō', en: 'Jump onto a counter' },
    { id: 'knock', text: 'なにか を おとそう', romaji: 'nanika o otosō', en: 'Knock something off (sorry!)' },
    { id: 'pigeons', text: 'はと を おいかけよう', romaji: 'hato o oikakeyō', en: 'Chase the pigeons' },
    { id: 'petted', text: 'なでて もらおう', romaji: 'nadete moraō', en: 'Sit near someone and get petted' },
    { id: 'words', text: 'ことば を 20 こ あつめよう', romaji: 'kotoba o nijukko atsumeyō', en: 'Collect 20 words' },
  ],
  ui: {
    wordbook: 'ことばノート',
    wordbookEn: 'Word book',
    goals: 'やること',
    goalsEn: 'Things to do',
    newWord: 'あたらしい ことば！',
  },
};
