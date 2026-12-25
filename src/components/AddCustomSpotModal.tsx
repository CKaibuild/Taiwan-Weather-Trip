import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, CloudRain, Plus, Sun, X } from 'lucide-react';
import {
  CITIES,
  REGIONS,
  SPOT_IMAGES,
  type CityId,
  type SpotItem,
  type WeatherMode,
} from '../data/taiwanSpots';
import { resolveAssetUrl } from '../utils/spots';

interface AddCustomSpotModalProps {
  isOpen: boolean;
  defaultCityId: CityId;
  defaultMode: WeatherMode;
  onClose: () => void;
  onAddSpot: (spot: SpotItem, alsoSaveToItinerary: boolean) => void;
}

interface ImageOption {
  id: string;
  label: string;
  url: string;
  alt: string;
}

const OUTDOOR_IMAGE_OPTIONS: ImageOption[] = [
  {
    id: 'outdoor-nature',
    label: '山林自然',
    url: SPOT_IMAGES.outdoorNature,
    alt: '台灣晴天山林步道與自然景觀',
  },
  {
    id: 'outdoor-waterfront',
    label: '水岸港灣',
    url: SPOT_IMAGES.outdoorWaterfront,
    alt: '台灣晴天海岸步道與水岸風光',
  },
  {
    id: 'outdoor-culture',
    label: '老街巷弄',
    url: SPOT_IMAGES.outdoorCulture,
    alt: '台灣晴天紅磚街屋與人文老街',
  },
];

const INDOOR_IMAGE_OPTIONS: ImageOption[] = [
  {
    id: 'indoor-museum',
    label: '藝文展館',
    url: SPOT_IMAGES.indoorMuseum,
    alt: '台灣雨天現代美術館與落地雨景',
  },
  {
    id: 'indoor-creative',
    label: '文創書店',
    url: SPOT_IMAGES.indoorCreative,
    alt: '台灣雨天室內設計書店與文創空間',
  },
  {
    id: 'indoor-teahouse',
    label: '老宅茶屋',
    url: SPOT_IMAGES.indoorTeahouse,
    alt: '台灣雨天溫潤木質茶館與靜謐庭院',
  },
];

export function AddCustomSpotModal({
  isOpen,
  defaultCityId,
  defaultMode,
  onClose,
  onAddSpot,
}: AddCustomSpotModalProps) {
  const [name, setName] = useState('');
  const [cityId, setCityId] = useState<CityId>(defaultCityId);
  const [mode, setMode] = useState<WeatherMode>(defaultMode);
  const [district, setDistrict] = useState('');
  const [category, setCategory] = useState('');
  const [duration, setDuration] = useState('1.5–2 小時');
  const [summary, setSummary] = useState('');
  const [transit, setTransit] = useState('');
  const [nearbyFood, setNearbyFood] = useState('');
  const [weatherTip, setWeatherTip] = useState('');
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [alsoSaveToItinerary, setAlsoSaveToItinerary] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setCityId(defaultCityId);
    setMode(defaultMode);
    setSelectedImageIdx(0);
    setErrorMessage('');
  }, [isOpen, defaultCityId, defaultMode]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const imageOptions = mode === 'indoor' ? INDOOR_IMAGE_OPTIONS : OUTDOOR_IMAGE_OPTIONS;
  const currentImage = imageOptions[selectedImageIdx] ?? imageOptions[0];
  const isIndoor = mode === 'indoor';
  const primaryButton = isIndoor
    ? 'bg-[#3B5B8C] hover:bg-[#2E4973] focus-visible:ring-[#3B5B8C]'
    : 'bg-[#0F766E] hover:bg-[#115E59] focus-visible:ring-[#0F766E]';

  const handleModeSwitch = (nextMode: WeatherMode) => {
    setMode(nextMode);
    setSelectedImageIdx(0);
  };

  const resetForm = () => {
    setName('');
    setDistrict('');
    setCategory('');
    setDuration('1.5–2 小時');
    setSummary('');
    setTransit('');
    setNearbyFood('');
    setWeatherTip('');
    setSelectedImageIdx(0);
    setAlsoSaveToItinerary(false);
    setErrorMessage('');
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedSummary = summary.trim();

    if (!trimmedName) {
      setErrorMessage('請輸入私房景點名稱。');
      return;
    }
    if (!trimmedSummary) {
      setErrorMessage('請簡單寫下這個景點的特色或推薦理由。');
      return;
    }

    const cityInfo = CITIES.find((c) => c.id === cityId) ?? CITIES[0];
    const newSpot: SpotItem = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      cityId: cityInfo.id,
      cityName: cityInfo.name,
      mode,
      name: trimmedName,
      district: district.trim() || '私房區域',
      category: category.trim() || (isIndoor ? '私房室內點' : '私房戶外點'),
      duration: duration.trim() || '1.5–2 小時',
      bestTime: isIndoor ? '雨天午後或全天皆宜' : '晴朗上午或傍晚微風時段',
      summary: trimmedSummary,
      highlight: '由你親手收藏的專屬私房口袋名單。',
      transit: transit.trim() || '建議依實際出發位置導航或搭乘當地大眾運輸前往',
      weatherTip:
        weatherTip.trim() ||
        (isIndoor
          ? '適合降雨機率高時安心造訪，建議攜帶輕便折傘方便進出銜接。'
          : '適合降雨機率低時出門走走，記得備好防曬與飲水。'),
      nearbyFood: nearbyFood.trim() || '探索周邊在地小店與咖啡館',
      imageUrl: currentImage.url,
      imageAlt: `${cityInfo.name}${trimmedName}（${currentImage.alt}）`,
      isCustom: true,
    };

    onAddSpot(newSpot, alsoSaveToItinerary);
    resetForm();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-custom-spot-title"
    >
      <div
        className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-h-[90vh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur-sm sm:px-8 sm:py-5">
          <div>
            <p className="text-xs font-medium text-slate-500">
              建立個人口袋名單 · 同步參與隨機抽籤
            </p>
            <h2
              id="add-custom-spot-title"
              className="mt-1 font-serif text-xl font-bold text-slate-900 sm:text-2xl"
            >
              加入自己的私房景點
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉新增私房景點視窗"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-5 py-5 sm:space-y-6 sm:px-8 sm:py-6" noValidate>
          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
            >
              {errorMessage}
            </div>
          )}

          {/* Row 1: City & Weather Mode */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="custom-city-select"
                className="block text-sm font-semibold text-slate-800"
              >
                所屬縣市（全台 22 縣市）
              </label>
              <div className="relative mt-2">
                <select
                  id="custom-city-select"
                  value={cityId}
                  onChange={(e) => setCityId(e.target.value as CityId)}
                  className="min-h-[44px] w-full appearance-none rounded-xl border border-slate-200 bg-[#F8FAFB] py-2.5 pr-10 pl-3.5 text-sm font-medium text-slate-900 transition-colors hover:border-slate-300 focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                >
                  {REGIONS.map((region) => (
                    <optgroup key={region.id} label={region.name}>
                      {CITIES.filter((city) => city.region === region.id).map((city) => (
                        <option key={city.id} value={city.id}>
                          {city.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
              </div>
            </div>

            <div>
              <span className="block text-sm font-semibold text-slate-800">
                適用天氣類型
              </span>
              <div
                className="mt-2 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1"
                role="group"
                aria-label="適用天氣類型"
              >
                <button
                  type="button"
                  onClick={() => handleModeSwitch('outdoor')}
                  aria-pressed={mode === 'outdoor'}
                  className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap sm:min-h-[38px] ${
                    mode === 'outdoor'
                      ? 'bg-white text-[#0F766E] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                  <span>晴天戶外</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('indoor')}
                  aria-pressed={mode === 'indoor'}
                  className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap sm:min-h-[38px] ${
                    mode === 'indoor'
                      ? 'bg-white text-[#3B5B8C] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CloudRain className="h-3.5 w-3.5 shrink-0 text-[#3B5B8C]" aria-hidden="true" />
                  <span>雨天室內</span>
                </button>
              </div>
            </div>
          </div>

          {/* Row 2: Spot Name */}
          <div>
            <label
              htmlFor="custom-spot-name"
              className="block text-sm font-semibold text-slate-800"
            >
              景點名稱 <span className="text-rose-600">*</span>
            </label>
            <input
              id="custom-spot-name"
              type="text"
              required
              maxLength={40}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errorMessage) setErrorMessage('');
              }}
              placeholder={
                isIndoor
                  ? '例如：溫州街巷弄老宅咖啡館、隱密獨立唱片行'
                  : '例如：陽明山冷擎步道秘境、安平夕陽堤防'
              }
              className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
            />
          </div>

          {/* Row 3: District, Category, Duration */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="custom-spot-district"
                className="block text-xs font-semibold text-slate-700"
              >
                行政區
              </label>
              <input
                id="custom-spot-district"
                type="text"
                maxLength={16}
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="例如：大安區"
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>

            <div>
              <label
                htmlFor="custom-spot-category"
                className="block text-xs font-semibold text-slate-700"
              >
                景點類型
              </label>
              <input
                id="custom-spot-category"
                type="text"
                maxLength={16}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder={isIndoor ? '例如：秘境茶館' : '例如：秘境觀景'}
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>

            <div>
              <label
                htmlFor="custom-spot-duration"
                className="block text-xs font-semibold text-slate-700"
              >
                建議停留時間
              </label>
              <input
                id="custom-spot-duration"
                type="text"
                maxLength={20}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="例如：2 小時"
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>
          </div>

          {/* Row 4: Summary */}
          <div>
            <label
              htmlFor="custom-spot-summary"
              className="block text-sm font-semibold text-slate-800"
            >
              私房介紹與亮點 <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="custom-spot-summary"
              required
              rows={3}
              maxLength={180}
              value={summary}
              onChange={(e) => {
                setSummary(e.target.value);
                if (errorMessage) setErrorMessage('');
              }}
              placeholder="寫下你喜歡這裡的原因、最佳拍照角度或推薦體驗..."
              className="mt-2 w-full resize-none rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
            />
          </div>

          {/* Row 5: Optional Transit, Food, Tip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="custom-spot-transit"
                className="block text-xs font-semibold text-slate-700"
              >
                交通方式（選填）
              </label>
              <input
                id="custom-spot-transit"
                type="text"
                maxLength={60}
                value={transit}
                onChange={(e) => setTransit(e.target.value)}
                placeholder="例如：捷運台電大樓站步行 8 分鐘"
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>

            <div>
              <label
                htmlFor="custom-spot-food"
                className="block text-xs font-semibold text-slate-700"
              >
                順路美食（選填）
              </label>
              <input
                id="custom-spot-food"
                type="text"
                maxLength={60}
                value={nearbyFood}
                onChange={(e) => setNearbyFood(e.target.value)}
                placeholder="例如：焦糖布丁、手工豆花"
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="custom-spot-tip"
              className="block text-xs font-semibold text-slate-700"
            >
              天氣或造訪小叮嚀（選填）
            </label>
            <input
              id="custom-spot-tip"
              type="text"
              maxLength={80}
              value={weatherTip}
              onChange={(e) => setWeatherTip(e.target.value)}
              placeholder="例如：靠窗座位視野最好，建議先電話確認營業日"
              className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
            />
          </div>

          {/* Row 6: Card Cover Visual Style */}
          <div>
            <span className="block text-xs font-semibold text-slate-700">
              卡片封面氛圍
            </span>
            <div className="mt-2 grid grid-cols-3 gap-3">
              {imageOptions.map((option, idx) => {
                const isSelected = idx === selectedImageIdx;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setSelectedImageIdx(idx)}
                    aria-pressed={isSelected}
                    className={`group overflow-hidden rounded-xl border text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                      isSelected
                        ? isIndoor
                          ? 'border-[#3B5B8C] ring-1 ring-[#3B5B8C]/30'
                          : 'border-[#0F766E] ring-1 ring-[#0F766E]/30'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                      <img
                        src={resolveAssetUrl(option.url)}
                        alt={option.alt}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    </div>
                    <p
                      className={`px-2.5 py-2 text-center text-xs font-medium ${
                        isSelected
                          ? isIndoor
                            ? 'text-[#3B5B8C]'
                            : 'text-[#0F766E]'
                          : 'text-slate-600'
                      }`}
                    >
                      {option.label}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional immediate add to itinerary */}
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={alsoSaveToItinerary}
              onChange={(e) => setAlsoSaveToItinerary(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
            />
            <span>新增後同時收進「今日行程清單」</span>
          </label>

          {/* Footer Actions */}
          <div className="sticky bottom-0 -mx-5 flex items-center justify-end gap-3 border-t border-slate-100 bg-white/95 px-5 py-4 backdrop-blur-sm sm:-mx-8 sm:px-8 sm:py-5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              取消
            </button>
            <button
              type="submit"
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${primaryButton}`}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>加入私房景點</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
