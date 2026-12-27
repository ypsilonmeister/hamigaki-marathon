// 森・海はゲームの中の架空の目印。数値は現実の距離・歩数・深さではない。
export const FOREST_DESTINATIONS=[
  {
    "id": "forest-stump",
    "name": "切りかぶの庭",
    "distance": 30,
    "description": "切りかぶのわきに、ふたばが出た。",
    "color": "#A1D984",
    "icon": "🌱",
    "course": "forest"
  },
  {
    "id": "forest-bridge",
    "name": "こけの石橋",
    "distance": 60,
    "description": "石橋のたもとに、小さな花がさいた。",
    "color": "#73C5AD",
    "icon": "🌉",
    "course": "forest"
  },
  {
    "id": "forest-squirrel",
    "name": "りすの広場",
    "distance": 85,
    "description": "りすが、どんぐりの芽に木の札を立てた。",
    "color": "#E0B074",
    "icon": "🐿️",
    "course": "forest"
  },
  {
    "id": "forest-sunlight",
    "name": "こもれびの丘",
    "distance": 100,
    "description": "丘に、きいろい花の道ができた。",
    "color": "#EACB67",
    "icon": "🌼",
    "course": "forest"
  },
  {
    "id": "forest-rain",
    "name": "雨つぶの池",
    "distance": 130,
    "description": "池のふちで、まるい葉が雨つぶを受けた。",
    "color": "#76BFDE",
    "icon": "💧",
    "course": "forest"
  },
  {
    "id": "forest-owl",
    "name": "ふくろうの大木",
    "distance": 160,
    "description": "ふくろうの木の下に、白い花がひらいた。",
    "color": "#A7A1DA",
    "icon": "🦉",
    "course": "forest"
  },
  {
    "id": "forest-firefly",
    "name": "ほたるの沢",
    "distance": 205,
    "description": "沢の若葉に、ほたるがひとつ、とまった。",
    "color": "#BBD675",
    "icon": "✨",
    "course": "forest"
  },
  {
    "id": "forest-cloud",
    "name": "雲の見晴らし台",
    "distance": 250,
    "description": "丘にのびた花が、空の風にゆれた。",
    "color": "#ACCADF",
    "icon": "☁️",
    "course": "forest"
  },
  {
    "id": "forest-ancient",
    "name": "千年樹の庭",
    "distance": 300,
    "description": "大きな木のそばに、あたらしい芽が出た。",
    "color": "#ECD081",
    "icon": "🌳",
    "course": "forest"
  }
];
export const OCEAN_DESTINATIONS=[
  {
    "id": "ocean-tidepool",
    "name": "しおだまりの入口",
    "distance": 30,
    "description": "小さなカニが、石のかげからのぞいた。",
    "color": "#64c9dc",
    "icon": "🦀",
    "course": "ocean"
  },
  {
    "id": "ocean-eelgrass",
    "name": "海草のトンネル",
    "distance": 60,
    "description": "長い葉がゆれて、カメの通り道が見えた。",
    "color": "#76c9a1",
    "icon": "🌿",
    "course": "ocean"
  },
  {
    "id": "ocean-shellbay",
    "name": "ほたての入り江",
    "distance": 85,
    "description": "すなに、しましまの貝がらを見つけた。",
    "color": "#dcbf97",
    "icon": "🐚",
    "course": "ocean"
  },
  {
    "id": "ocean-jelly",
    "name": "くらげの広場",
    "distance": 100,
    "description": "すきとおったかさが、ぽん、ぽんとひらく。",
    "color": "#c9a0e0",
    "icon": "🪼",
    "course": "ocean"
  },
  {
    "id": "ocean-sardines",
    "name": "いわしの銀の川",
    "distance": 130,
    "description": "魚のむれがいっせいに曲がって、銀色に光った。",
    "color": "#a5d2f4",
    "icon": "🐟",
    "course": "ocean"
  },
  {
    "id": "ocean-arch",
    "name": "岩のめがね橋",
    "distance": 160,
    "description": "ふたつの岩の穴から、むこうの青い海が見えた。",
    "color": "#c2c8d3",
    "icon": "🪨",
    "course": "ocean"
  },
  {
    "id": "ocean-sunbeam",
    "name": "ひかりの砂地",
    "distance": 205,
    "description": "波がゆれるたび、すなの上の光のあみも動く。",
    "color": "#efd277",
    "icon": "☀️",
    "course": "ocean"
  },
  {
    "id": "ocean-anemone",
    "name": "クマノミの庭",
    "distance": 250,
    "description": "イソギンチャクのすきまから、オレンジの顔がちらり。",
    "color": "#f0ae76",
    "icon": "🐠",
    "course": "ocean"
  },
  {
    "id": "ocean-coral",
    "name": "にじいろサンゴ礁",
    "distance": 300,
    "description": "カメがふりかえった。海図の目印がひとつ増えた！",
    "color": "#ef9fc7",
    "icon": "🪸",
    "course": "ocean"
  }
];
export const FOREST_UPGRADES=[
  {
    "id": "forest-compass",
    "name": "木の実のコンパス",
    "description": "配達先への近道を見つける。",
    "cost": 25,
    "boost": 20,
    "icon": "🧭",
    "course": "forest"
  },
  {
    "id": "forest-cart",
    "name": "木の葉の荷車",
    "description": "たね袋をのせて、次の庭までころころ。",
    "cost": 45,
    "boost": 40,
    "icon": "🛒",
    "course": "forest"
  },
  {
    "id": "forest-balloon",
    "name": "たんぽぽ気球",
    "description": "わた毛の風にのって、遠くの庭へ。",
    "cost": 65,
    "boost": 60,
    "icon": "🎈",
    "course": "forest"
  }
];
export const OCEAN_UPGRADES=[
  {
    "id": "ocean-compass",
    "name": "うずまきコンパス",
    "description": "探検艇がカメの通り道を見つける。",
    "cost": 25,
    "boost": 20,
    "icon": "🧭",
    "course": "ocean"
  },
  {
    "id": "ocean-lens",
    "name": "遠見の水中めがね",
    "description": "遠くの目印を見つけるゲームの道具。",
    "cost": 45,
    "boost": 40,
    "icon": "🥽",
    "course": "ocean"
  },
  {
    "id": "ocean-propeller",
    "name": "あわのスクリュー",
    "description": "探検艇がカメと遠くまで進む。",
    "cost": 65,
    "boost": 60,
    "icon": "🫧",
    "course": "ocean"
  }
];
export const EXPLORE_LABELS=Object.freeze({
  forest:{name:'もり',title:'きつねの たね配達',atlas:'たねの地図',shop:'森の道具屋',traveler:'たね配達',unit:'みちのり',icon:'🌳'},
  ocean:{name:'うみ',title:'カメとつくる さんごの海図',atlas:'さんごの海図',shop:'海の道具屋',traveler:'海の探検艇',unit:'たび',icon:'🌊'},
  space:{name:'うちゅう',title:'星をめぐる旅',atlas:'星のずかん',shop:'宇宙船の強化',traveler:'宇宙船',unit:'ひこう',icon:'✦'}
});
