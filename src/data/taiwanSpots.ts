export type RegionId = 'north' | 'central' | 'south' | 'east' | 'islands';

export type CityId =
  | 'keelung'
  | 'taipei'
  | 'new-taipei'
  | 'taoyuan'
  | 'hsinchu-city'
  | 'hsinchu-county'
  | 'miaoli'
  | 'taichung'
  | 'changhua'
  | 'nantou'
  | 'yunlin'
  | 'chiayi-city'
  | 'chiayi-county'
  | 'tainan'
  | 'kaohsiung'
  | 'pingtung'
  | 'yilan'
  | 'hualien'
  | 'taitung'
  | 'penghu'
  | 'kinmen'
  | 'lienchiang';

export type WeatherMode = 'outdoor' | 'indoor';

export interface RegionInfo {
  id: RegionId;
  name: string;
  shortLabel: string;
}

export interface SpotItem {
  id: string;
  cityId: CityId;
  cityName: string;
  mode: WeatherMode;
  name: string;
  district: string;
  category: string;
  duration: string;
  bestTime: string;
  summary: string;
  highlight: string;
  transit: string;
  weatherTip: string;
  nearbyFood: string;
  imageUrl: string;
  imageAlt: string;
  fallbackImageUrl?: string;
  imageSource?: string;
  isCurated?: boolean;
  isCustom?: boolean;
}

export interface CityInfo {
  id: CityId;
  name: string;
  region: RegionId;
  shortNote: string;
  defaultRainChance: number;
}

export const SPOT_IMAGES = {
  outdoorNature: 'images/taiwan_outdoor_nature_1797867694528.jpg',
  outdoorWaterfront: 'images/taiwan_outdoor_waterfront_1797867695035.jpg',
  outdoorCulture: 'images/taiwan_outdoor_culture_1797867697587.jpg',
  indoorMuseum: 'images/taiwan_indoor_museum_1797867697128.jpg',
  indoorCreative: 'images/taiwan_indoor_creative_1797867697378.jpg',
  indoorTeahouse: 'images/taiwan_indoor_teahouse_1797867698828.jpg',
} as const;

export const REGIONS: RegionInfo[] = [
  { id: 'north', name: '北部地區', shortLabel: '北部' },
  { id: 'central', name: '中部地區', shortLabel: '中部' },
  { id: 'south', name: '南部地區', shortLabel: '南部' },
  { id: 'east', name: '東部地區', shortLabel: '東部' },
  { id: 'islands', name: '離島地區', shortLabel: '離島' },
];

export const CITIES: CityInfo[] = [
  // 北部地區 (6)
  {
    id: 'keelung',
    name: '基隆市',
    region: 'north',
    shortNote: '色彩漁港、和平島奇岩與海科館交織的山海雨都',
    defaultRainChance: 60,
  },
  {
    id: 'taipei',
    name: '台北市',
    region: 'north',
    shortNote: '山城步道與密集捷運串連的美術館與老宅茶屋',
    defaultRainChance: 30,
  },
  {
    id: 'new-taipei',
    name: '新北市',
    region: 'north',
    shortNote: '北海岸海景走廊、淡水河岸與工藝博物館群',
    defaultRainChance: 45,
  },
  {
    id: 'taoyuan',
    name: '桃園市',
    region: 'north',
    shortNote: '石門湖光山色、大溪老街與青埔都會藝文空間',
    defaultRainChance: 35,
  },
  {
    id: 'hsinchu-city',
    name: '新竹市',
    region: 'north',
    shortNote: '竹塹百年舊城、南寮夕陽海岸與玻璃工藝美學',
    defaultRainChance: 25,
  },
  {
    id: 'hsinchu-county',
    name: '新竹縣',
    region: 'north',
    shortNote: '司馬庫斯神木、北埔客庄古蹟與湖光山城慢旅',
    defaultRainChance: 25,
  },

  // 中部地區 (5)
  {
    id: 'miaoli',
    name: '苗栗縣',
    region: 'central',
    shortNote: '舊山線鐵道、南庄桂花慢城與三義木雕客家館',
    defaultRainChance: 25,
  },
  {
    id: 'taichung',
    name: '台中市',
    region: 'central',
    shortNote: '草悟道綠園與清水海風，雨天有歌劇院與美術館',
    defaultRainChance: 20,
  },
  {
    id: 'changhua',
    name: '彰化縣',
    region: 'central',
    shortNote: '鹿港紅磚古街、田尾花園單車與玻璃工藝博物館',
    defaultRainChance: 15,
  },
  {
    id: 'nantou',
    name: '南投縣',
    region: 'central',
    shortNote: '日月潭湖山、清境雲海與埔里水里工藝老茶廠',
    defaultRainChance: 25,
  },
  {
    id: 'yunlin',
    name: '雲林縣',
    region: 'central',
    shortNote: '古坑咖啡綠廊、虎尾糖鐵老屋與偶戲文化小鎮',
    defaultRainChance: 15,
  },

  // 南部地區 (5)
  {
    id: 'chiayi-city',
    name: '嘉義市',
    region: 'south',
    shortNote: '檜意森活村木屋、東市場美味與絕美市立美術館',
    defaultRainChance: 15,
  },
  {
    id: 'chiayi-county',
    name: '嘉義縣',
    region: 'south',
    shortNote: '阿里山日出雲海、西海岸夕陽與故宮南院藝術行',
    defaultRainChance: 15,
  },
  {
    id: 'tainan',
    name: '台南市',
    region: 'south',
    shortNote: '紅磚古蹟巷弄與四草水岸，午後躲雨就進古都展館',
    defaultRainChance: 15,
  },
  {
    id: 'kaohsiung',
    name: '高雄市',
    region: 'south',
    shortNote: '港灣大港橋與駁二倉庫群，晴雨都好走的輕軌慢旅',
    defaultRainChance: 25,
  },
  {
    id: 'pingtung',
    name: '屏東縣',
    region: 'south',
    shortNote: '墾丁湛藍海岸、勝利星村眷村與森系總圖海生館',
    defaultRainChance: 15,
  },

  // 東部地區 (3，含宜蘭)
  {
    id: 'yilan',
    name: '宜蘭縣',
    region: 'east',
    shortNote: '太平山霧林、龜山島外澳海岸與蘭陽博物館人文',
    defaultRainChance: 40,
  },
  {
    id: 'hualien',
    name: '花蓮縣',
    region: 'east',
    shortNote: '七星潭礫石海灣、縱谷森林與文創石雕慢活節奏',
    defaultRainChance: 30,
  },
  {
    id: 'taitung',
    name: '台東縣',
    region: 'east',
    shortNote: '池上伯朗稻浪、太平洋三仙台與史前南島博物館',
    defaultRainChance: 25,
  },

  // 離島地區 (3)
  {
    id: 'penghu',
    name: '澎湖縣',
    region: 'islands',
    shortNote: '跨海大橋雙心石滬、玄武岩奇景與生活海洋展館',
    defaultRainChance: 20,
  },
  {
    id: 'kinmen',
    name: '金門縣',
    region: 'islands',
    shortNote: '閩南燕尾古厝、戰地花崗坑道與高粱酒香老街',
    defaultRainChance: 20,
  },
  {
    id: 'lienchiang',
    name: '連江縣',
    region: 'islands',
    shortNote: '芹壁石屋海景、東引白色燈塔與北海坑道藍眼淚',
    defaultRainChance: 25,
  },
];

export interface WeatherGuidance {
  mode: WeatherMode;
  statusLabel: string;
  headline: string;
  subline: string;
  tips: {
    label: string;
    detail: string;
  }[];
}

export function getWeatherGuidance(rainChance: number): WeatherGuidance {
  if (rainChance >= 80) {
    return {
      mode: 'indoor',
      statusLabel: '降雨機率極高 · 全室內舒適備案',
      headline: '雨勢明顯，轉進高質感室內場館最自在',
      subline: '已自動切換至雨天室內備案，優先挑選捷運／大眾運輸易達、久待也舒適的展館與茶屋。',
      tips: [
        { label: '雨具與鞋履', detail: '建議攜帶抗風長傘或防潑水鞋，避免布面球鞋浸濕影響心情。' },
        { label: '交通動線', detail: '優先搭乘捷運、輕軌或火車，善用地下連通道與騎樓銜接。' },
        { label: '行程節奏', detail: '安排 1–2 個可停留兩小時以上的展館與茶屋，不必趕場。' },
      ],
    };
  }
  if (rainChance >= 50) {
    return {
      mode: 'indoor',
      statusLabel: '雨天機率過半 · 啟動室內備案',
      headline: '降雨機率達 50% 以上，改走優雅室內路線',
      subline: '隨時可能飄雨的天氣最適合看展、逛獨立書店與在窗邊喝杯熱茶，從容不怕淋濕。',
      tips: [
        { label: '隨身裝備', detail: '包包放一把輕量摺疊傘與薄針織外套，應對室內空調溫差。' },
        { label: '彈性安排', detail: '雨停空檔可就近在園區走廊或騎樓散步，動靜皆宜。' },
        { label: '貼心提醒', detail: '部分室內老宅茶屋需脫鞋入內，多備一雙乾爽棉襪更安心。' },
      ],
    };
  }
  if (rainChance >= 25) {
    return {
      mode: 'outdoor',
      statusLabel: '多雲微風 · 適合戶外散步',
      headline: '降雨機率偏低，正好出發享受戶外微風',
      subline: '雲量適中不酷曬，已為你挑選最適合漫步、觀海與走訪歷史街區的精選戶外景點。',
      tips: [
        { label: '穿搭建議', detail: '透氣棉麻或洋蔥式薄外套，午後微風吹拂時最舒適。' },
        { label: '備用輕裝', detail: '可順手帶一把晴雨兩用輕量折傘，遮陽兼防突來小陣雨。' },
        { label: '黃金時段', detail: '15:30 至日落前光線最柔和，水岸與老街怎麼拍都好看。' },
      ],
    };
  }
  return {
    mode: 'outdoor',
    statusLabel: '晴朗好天氣 · 戶外首選日',
    headline: '藍天透徹視野極佳，盡情擁抱台灣山海與老街',
    subline: '絕佳出遊日！已為你展開該縣市最具代表性的晴天戶外清單，山林、水岸與街區一次收錄。',
    tips: [
      { label: '防曬補水', detail: '晴空紫外線偏強，建議攜帶太陽眼鏡、防曬乳與隨行水壺。' },
      { label: '步履輕盈', detail: '穿上透氣好走的運動鞋或休閒鞋，從步道一路散步到老街小吃。' },
      { label: '拍照時機', detail: '清晨山景最清澈，傍晚海港夕陽最動人，建議依時段錯峰出發。' },
    ],
  };
}
