import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  CloudDrizzle,
  CloudRain,
  CloudSun,
  Compass,
  Download,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shuffle,
  Sun,
  Thermometer,
  Utensils,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CITIES,
  REGIONS,
  getWeatherGuidance,
  type CityId,
  type RegionId,
  type SpotItem,
} from './data/taiwanSpots';
import { fetchFoodsDataset, type FoodItem } from './utils/foods';
import { fetchSpotsDataset } from './utils/spots';
import {
  fetchWeatherDataset,
  findCityWeather,
  findUpcomingHolidayBlock,
  formatActiveForecastLabel,
  formatUpdatedAt,
  getActiveForecastSnapshot,
  getDefaultPeriodPart,
  getDefaultSlotIndex,
  getRecommendationTier,
  sortSpotsForSlot,
  type PeriodPart,
  type WeatherDatasetV2,
} from './utils/weather';
import {
  detectInAppBrowser,
  isIosDevice,
  isStandaloneDisplayMode,
  type BeforeInstallPromptEvent,
} from './utils/pwa';
import {
  createDefaultMultiDayState,
  loadMultiDayState,
  saveMultiDayState,
  type MultiDayTripState,
} from './utils/multiDayTrip';
import { AddCustomSpotModal } from './components/AddCustomSpotModal';
import { BrandLogo } from './components/BrandLogo';
import { DayTripPlanner } from './components/DayTripPlanner';
import { FeaturedSpotlight } from './components/FeaturedSpotlight';
import { FoodExplorer } from './components/FoodExplorer';
import { ForecastTimeline } from './components/ForecastTimeline';
import { ItineraryDrawer } from './components/ItineraryDrawer';
import { MultiDayPlanner } from './components/MultiDayPlanner';
import { PwaInstallModal } from './components/PwaInstallModal';
import { SpotCard } from './components/SpotCard';
import { SpotDetailModal } from './components/SpotDetailModal';

type ExploreTab = 'spots' | 'foods' | 'day-trip' | 'multi-day';

const STORAGE_KEY = 'sunny-rainy-taiwan-saved-spots-v1';
const CUSTOM_SPOTS_STORAGE_KEY = 'sunny-rainy-taiwan-custom-spots-v1';

function loadSavedSpotIds(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function loadCustomSpots(): SpotItem[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_SPOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SpotItem =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.cityId === 'string' &&
          (item.mode === 'outdoor' || item.mode === 'indoor')
      )
      .map((item) => ({ ...item, isCustom: true }));
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ExploreTab>('spots');
  const [selectedCityId, setSelectedCityId] = useState<CityId>('taipei');
  const [selectedRegionFilter, setSelectedRegionFilter] = useState<'all' | RegionId>('all');
  const [rainChance, setRainChance] = useState<number>(30);
  const [spotsData, setSpotsData] = useState<SpotItem[]>([]);
  const [spotsStatus, setSpotsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [spotsReloadKey, setSpotsReloadKey] = useState<number>(0);
  const [foodsData, setFoodsData] = useState<FoodItem[]>([]);
  const [foodsStatus, setFoodsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [foodsReloadKey, setFoodsReloadKey] = useState<number>(0);
  const [weatherData, setWeatherData] = useState<WeatherDatasetV2 | null>(null);
  const [weatherStatus, setWeatherStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(0);
  const [selectedSlotIndex, setSelectedSlotIndex] = useState<number>(0);
  const [selectedPeriodPart, setSelectedPeriodPart] = useState<PeriodPart>('day');
  const [isManualOverride, setIsManualOverride] = useState<boolean>(false);
  const [weatherReloadKey, setWeatherReloadKey] = useState<number>(0);
  const [featuredSpotId, setFeaturedSpotId] = useState<string | null>(null);
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [activeDetailSpot, setActiveDetailSpot] = useState<SpotItem | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState<boolean>(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() =>
    isStandaloneDisplayMode()
  );
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [isInAppBannerDismissed, setIsInAppBannerDismissed] = useState<boolean>(false);
  const [savedSpotIds, setSavedSpotIds] = useState<string[]>(() => loadSavedSpotIds());
  const [customSpots, setCustomSpots] = useState<SpotItem[]>(() => loadCustomSpots());
  const [multiDayState, setMultiDayState] = useState<MultiDayTripState>(
    () => loadMultiDayState() ?? createDefaultMultiDayState('taichung')
  );
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [deletedSpotBackup, setDeletedSpotBackup] = useState<{
    spot: SpotItem;
    wasSaved: boolean;
  } | null>(null);
  const [drawNonce, setDrawNonce] = useState<number>(0);
  const [spotSearchQuery, setSpotSearchQuery] = useState<string>('');
  const [visibleSpotLimit, setVisibleSpotLimit] = useState<number>(12);

  const drawTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const spotlightSectionRef = useRef<HTMLDivElement | null>(null);
  const selectedCityIdRef = useRef<CityId>(selectedCityId);
  const selectedDayIndexRef = useRef<number>(selectedDayIndex);
  const selectedSlotIndexRef = useRef<number>(selectedSlotIndex);
  const selectedPeriodPartRef = useRef<PeriodPart>(selectedPeriodPart);
  const isManualOverrideRef = useRef<boolean>(isManualOverride);

  selectedCityIdRef.current = selectedCityId;
  selectedDayIndexRef.current = selectedDayIndex;
  selectedSlotIndexRef.current = selectedSlotIndex;
  selectedPeriodPartRef.current = selectedPeriodPart;
  isManualOverrideRef.current = isManualOverride;

  const recommendationTier = getRecommendationTier(rainChance);
  const isRainyMode = recommendationTier === 'rainy';
  const activeMode = isRainyMode ? 'indoor' : 'outdoor';

  const allSpots = useMemo(
    () => [...customSpots, ...spotsData],
    [customSpots, spotsData]
  );

  const filteredOverviewCities = useMemo(
    () =>
      selectedRegionFilter === 'all'
        ? CITIES
        : CITIES.filter((city) => city.region === selectedRegionFilter),
    [selectedRegionFilter]
  );

  const currentCity = useMemo(
    () => CITIES.find((c) => c.id === selectedCityId) ?? CITIES[0],
    [selectedCityId]
  );

  const currentCityWeather = useMemo(
    () => findCityWeather(weatherData, currentCity.name),
    [weatherData, currentCity.name]
  );

  const currentDays = currentCityWeather?.days ?? [];
  const selectedDay = useMemo(() => {
    if (currentDays.length === 0) return null;
    const safeIdx = Math.max(0, Math.min(selectedDayIndex, currentDays.length - 1));
    return currentDays[safeIdx] ?? currentDays[0];
  }, [currentDays, selectedDayIndex]);
  const holidayBlock = useMemo(
    () => findUpcomingHolidayBlock(currentDays),
    [currentDays]
  );

  const activeSnapshot = useMemo(
    () =>
      getActiveForecastSnapshot(
        currentCityWeather,
        selectedDayIndex,
        selectedSlotIndex,
        selectedPeriodPart
      ),
    [currentCityWeather, selectedDayIndex, selectedSlotIndex, selectedPeriodPart]
  );

  const hasLiveWeather = weatherStatus === 'ready' && activeSnapshot !== null;
  const rawUpdatedAt = weatherData?.updatedAt || '';
  const formattedUpdatedAt = useMemo(
    () => formatUpdatedAt(rawUpdatedAt),
    [rawUpdatedAt]
  );
  const formattedForecastPeriod = useMemo(
    () => formatActiveForecastLabel(activeSnapshot),
    [activeSnapshot]
  );

  const visibleSpots = useMemo(() => {
    const filtered = allSpots.filter(
      (spot) => spot.cityId === selectedCityId && spot.mode === activeMode
    );
    return sortSpotsForSlot(filtered, activeSnapshot?.timeOfDay ?? 'day');
  }, [allSpots, selectedCityId, activeMode, activeSnapshot?.timeOfDay]);

  const filteredVisibleSpots = useMemo(() => {
    const q = spotSearchQuery.trim().toLowerCase();
    if (!q) return visibleSpots;
    return visibleSpots.filter(
      (spot) =>
        spot.name.toLowerCase().includes(q) ||
        spot.district.toLowerCase().includes(q) ||
        spot.category.toLowerCase().includes(q) ||
        spot.summary.toLowerCase().includes(q)
    );
  }, [visibleSpots, spotSearchQuery]);

  const displayedSpots = useMemo(
    () => filteredVisibleSpots.slice(0, visibleSpotLimit),
    [filteredVisibleSpots, visibleSpotLimit]
  );

  useEffect(() => {
    setSpotSearchQuery('');
    setVisibleSpotLimit(12);
  }, [selectedCityId, activeMode]);

  const featuredSpot = useMemo(
    () => visibleSpots.find((spot) => spot.id === featuredSpotId) ?? null,
    [visibleSpots, featuredSpotId]
  );

  const savedSpots = useMemo(() => {
    const byId = new Map(allSpots.map((spot) => [spot.id, spot]));
    return savedSpotIds
      .map((id) => byId.get(id))
      .filter((spot): spot is SpotItem => Boolean(spot));
  }, [allSpots, savedSpotIds]);

  const spotBreakdownByCity = useMemo(() => {
    const counts = new Map<CityId, { outdoor: number; indoor: number }>();
    for (const spot of allSpots) {
      const entry = counts.get(spot.cityId) ?? { outdoor: 0, indoor: 0 };
      if (spot.mode === 'outdoor') {
        entry.outdoor += 1;
      } else {
        entry.indoor += 1;
      }
      counts.set(spot.cityId, entry);
    }
    return counts;
  }, [allSpots]);

  const guidance = useMemo(() => getWeatherGuidance(rainChance), [rainChance]);

  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    setSpotsStatus('loading');
    fetchSpotsDataset(controller.signal)
      .then((dataset) => {
        if (!isActive) return;
        setSpotsData(dataset.spots);
        setSpotsStatus('ready');
      })
      .catch((error: unknown) => {
        if (
          !isActive ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return;
        }
        setSpotsStatus('error');
      });

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [spotsReloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    setFoodsStatus('loading');
    fetchFoodsDataset(controller.signal)
      .then((dataset) => {
        if (!isActive) return;
        setFoodsData(dataset.foods);
        setFoodsStatus('ready');
      })
      .catch((error: unknown) => {
        if (
          !isActive ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return;
        }
        setFoodsStatus('error');
      });

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [foodsReloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    setWeatherStatus('loading');
    fetchWeatherDataset(controller.signal)
      .then((dataset) => {
        if (!isActive) return;
        setWeatherData(dataset);
        setWeatherStatus('ready');

        if (!isManualOverrideRef.current) {
          const activeCity =
            CITIES.find((c) => c.id === selectedCityIdRef.current) ?? CITIES[0];
          const liveWeather = findCityWeather(dataset, activeCity.name);
          const snapshot = getActiveForecastSnapshot(
            liveWeather,
            selectedDayIndexRef.current,
            selectedSlotIndexRef.current,
            selectedPeriodPartRef.current
          );
          if (snapshot) {
            setRainChance(snapshot.effectivePop);
          }
        }
      })
      .catch((error: unknown) => {
        if (
          !isActive ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          return;
        }
        setWeatherStatus('error');
      });

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [weatherReloadKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(savedSpotIds));
    } catch {
      // Ignore storage quota errors in restricted preview contexts
    }
  }, [savedSpotIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CUSTOM_SPOTS_STORAGE_KEY,
        JSON.stringify(customSpots)
      );
    } catch {
      // Ignore storage quota errors in restricted preview contexts
    }
  }, [customSpots]);

  useEffect(() => {
    saveMultiDayState(multiDayState);
  }, [multiDayState]);

  useEffect(() => {
    const hasOverlay =
      isAddModalOpen ||
      isDrawerOpen ||
      isInstallModalOpen ||
      activeDetailSpot !== null;
    if (!hasOverlay) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isAddModalOpen, isDrawerOpen, isInstallModalOpen, activeDetailSpot]);

  useEffect(() => {
    const themeMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    if (themeMeta) {
      themeMeta.content = isRainyMode ? '#3B5B8C' : '#0F766E';
    }
  }, [isRainyMode]);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setDeferredInstallPrompt(null);
      setIsStandalone(true);
      setIsInstallModalOpen(false);
    };
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (drawNonce === 0 || !featuredSpot) return;
    spotlightSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  }, [drawNonce, featuredSpot]);

  useEffect(() => {
    return () => {
      if (drawTimerRef.current !== null) {
        window.clearTimeout(drawTimerRef.current);
      }
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const syncRainFromSnapshot = (
    nextPop: number,
    prevRainValue = rainChance
  ) => {
    const prevRainy = prevRainValue >= 50;
    const nextRainy = nextPop >= 50;
    setRainChance(nextPop);
    setIsManualOverride(false);
    if (prevRainy !== nextRainy) {
      setFeaturedSpotId(null);
    }
  };

  const handleCityChange = (nextCityId: CityId) => {
    const nextCity = CITIES.find((c) => c.id === nextCityId) ?? CITIES[0];
    const liveWeather = findCityWeather(weatherData, nextCity.name);
    const snapshot = getActiveForecastSnapshot(
      liveWeather,
      selectedDayIndex,
      selectedSlotIndex,
      selectedPeriodPart
    );
    setSelectedCityId(nextCityId);
    setIsManualOverride(false);
    setRainChance(snapshot ? snapshot.effectivePop : nextCity.defaultRainChance);
    setFeaturedSpotId(null);
  };

  const handleDayChange = (nextDayIndex: number) => {
    if (currentDays.length === 0) return;
    const safeDayIdx = Math.max(0, Math.min(nextDayIndex, currentDays.length - 1));
    const targetDay = currentDays[safeDayIdx];
    const nextSlotIdx = getDefaultSlotIndex(targetDay, safeDayIdx);
    const nextPeriod = getDefaultPeriodPart(targetDay);

    setSelectedDayIndex(safeDayIdx);
    setSelectedSlotIndex(nextSlotIdx);
    setSelectedPeriodPart(nextPeriod);

    const snapshot = getActiveForecastSnapshot(
      currentCityWeather,
      safeDayIdx,
      nextSlotIdx,
      nextPeriod
    );
    if (snapshot) {
      syncRainFromSnapshot(snapshot.effectivePop);
    }
  };

  const handleSelectHolidayBlock = () => {
    const { dayIndices, startIndex } = holidayBlock;
    if (startIndex === null || dayIndices.length === 0) return;

    const currentPos = dayIndices.indexOf(selectedDayIndex);
    if (currentPos >= 0 && dayIndices.length > 1) {
      const nextPos = (currentPos + 1) % dayIndices.length;
      handleDayChange(dayIndices[nextPos]);
      return;
    }
    handleDayChange(startIndex);
  };

  const handleSlotChange = (nextSlotIndex: number) => {
    setSelectedSlotIndex(nextSlotIndex);
    const snapshot = getActiveForecastSnapshot(
      currentCityWeather,
      selectedDayIndex,
      nextSlotIndex,
      selectedPeriodPart
    );
    if (snapshot) {
      syncRainFromSnapshot(snapshot.effectivePop);
    }
  };

  const handlePeriodPartChange = (nextPart: PeriodPart) => {
    setSelectedPeriodPart(nextPart);
    const snapshot = getActiveForecastSnapshot(
      currentCityWeather,
      selectedDayIndex,
      selectedSlotIndex,
      nextPart
    );
    if (snapshot) {
      syncRainFromSnapshot(snapshot.effectivePop);
    }
  };

  const handleRainChanceChange = (nextValue: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextValue)));
    const prevRainy = rainChance >= 50;
    const nextRainy = clamped >= 50;
    setRainChance(clamped);
    setIsManualOverride(true);
    if (prevRainy !== nextRainy) {
      setFeaturedSpotId(null);
    }
  };

  const handleResetToLiveWeather = () => {
    if (!activeSnapshot) return;
    syncRainFromSnapshot(activeSnapshot.effectivePop);
  };

  const handleRetryWeatherFetch = () => {
    isManualOverrideRef.current = false;
    setIsManualOverride(false);
    setWeatherReloadKey((prev) => prev + 1);
  };

  const handleInstallAppClick = async () => {
    if (deferredInstallPrompt) {
      try {
        await deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setDeferredInstallPrompt(null);
        }
      } catch {
        setIsInstallModalOpen(true);
      }
      return;
    }
    setIsInstallModalOpen(true);
  };

  const handleDrawRandomSpot = () => {
    if (visibleSpots.length === 0) return;

    if (drawTimerRef.current !== null) {
      window.clearTimeout(drawTimerRef.current);
    }

    setIsDrawing(true);

    const candidates =
      visibleSpots.length > 1
        ? visibleSpots.filter((spot) => spot.id !== featuredSpotId)
        : visibleSpots;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];

    drawTimerRef.current = window.setTimeout(() => {
      setFeaturedSpotId(picked.id);
      setIsDrawing(false);
      setDrawNonce((prev) => prev + 1);
    }, 160);
  };

  const handleToggleSave = (spot: SpotItem) => {
    setSavedSpotIds((prev) =>
      prev.includes(spot.id)
        ? prev.filter((id) => id !== spot.id)
        : [...prev, spot.id]
    );
  };

  const handleRemoveSavedSpot = (spotId: string) => {
    setSavedSpotIds((prev) => prev.filter((id) => id !== spotId));
  };

  const handleClearSavedSpots = () => {
    setSavedSpotIds([]);
  };

  const showNotice = (message: string, durationMs = 5000) => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setStatusNotice(message);
    noticeTimerRef.current = window.setTimeout(() => {
      setStatusNotice(null);
      setDeletedSpotBackup(null);
    }, durationMs);
  };

  const handleAddCustomSpot = (newSpot: SpotItem, alsoSaveToItinerary: boolean) => {
    setDeletedSpotBackup(null);
    setCustomSpots((prev) => [newSpot, ...prev]);

    if (alsoSaveToItinerary) {
      setSavedSpotIds((prev) =>
        prev.includes(newSpot.id) ? prev : [...prev, newSpot.id]
      );
    }

    const targetCity = CITIES.find((c) => c.id === newSpot.cityId) ?? currentCity;
    const targetLiveWeather = findCityWeather(weatherData, targetCity.name);
    const targetSnapshot = getActiveForecastSnapshot(
      targetLiveWeather,
      selectedDayIndex,
      selectedSlotIndex,
      selectedPeriodPart
    );
    let nextRain = rainChance;

    if (newSpot.cityId !== selectedCityId) {
      setSelectedCityId(newSpot.cityId);
      setFeaturedSpotId(null);
      nextRain = targetSnapshot
        ? targetSnapshot.effectivePop
        : targetCity.defaultRainChance;
      setRainChance(nextRain);
      setIsManualOverride(false);
    }

    if (newSpot.mode === 'indoor' && nextRain < 50) {
      setRainChance(65);
      setIsManualOverride(true);
      setFeaturedSpotId(null);
    } else if (newSpot.mode === 'outdoor' && nextRain >= 50) {
      setRainChance(25);
      setIsManualOverride(true);
      setFeaturedSpotId(null);
    }

    showNotice(
      `已加入私房景點「${newSpot.name}」至${newSpot.cityName}${
        newSpot.mode === 'indoor' ? '雨天室內備案' : '晴天戶外景點'
      }。`
    );
  };

  const handleDeleteCustomSpot = (spotId: string) => {
    const target = customSpots.find((spot) => spot.id === spotId);
    if (!target) return;
    const wasSaved = savedSpotIds.includes(spotId);
    setDeletedSpotBackup({ spot: target, wasSaved });
    setCustomSpots((prev) => prev.filter((spot) => spot.id !== spotId));
    setSavedSpotIds((prev) => prev.filter((id) => id !== spotId));
    if (featuredSpotId === spotId) {
      setFeaturedSpotId(null);
    }
    showNotice(`已移除私房景點「${target.name}」。`, 6500);
  };

  const handleUndoDeleteCustomSpot = () => {
    if (!deletedSpotBackup) return;
    const { spot, wasSaved } = deletedSpotBackup;
    setCustomSpots((prev) =>
      prev.some((item) => item.id === spot.id) ? prev : [spot, ...prev]
    );
    if (wasSaved) {
      setSavedSpotIds((prev) =>
        prev.includes(spot.id) ? prev : [...prev, spot.id]
      );
    }
    setDeletedSpotBackup(null);
    showNotice(`已復原私房景點「${spot.name}」。`, 3500);
  };

  const renderWeatherIcon = (sizeClass = 'h-4 w-4') => {
    if (rainChance >= 80) {
      return <CloudRain className={`${sizeClass} text-[#2563EB]`} aria-hidden="true" />;
    }
    if (rainChance >= 50) {
      return <CloudDrizzle className={`${sizeClass} text-[#3B5B8C]`} aria-hidden="true" />;
    }
    if (rainChance >= 25) {
      return <CloudSun className={`${sizeClass} text-[#0F766E]`} aria-hidden="true" />;
    }
    return <Sun className={`${sizeClass} text-amber-500`} aria-hidden="true" />;
  };

  const accentColorHex = isRainyMode ? '#3B5B8C' : '#0F766E';
  const sliderTrackBackground = `linear-gradient(to right, ${accentColorHex} 0%, ${accentColorHex} ${rainChance}%, #E2E8F0 ${rainChance}%, #E2E8F0 100%)`;
  const isIos = useMemo(() => isIosDevice(), []);
  const inAppBrowser = useMemo(() => detectInAppBrowser(), []);

  return (
    <div
      className={`relative min-h-screen overflow-x-clip text-slate-900 transition-colors duration-500 ${
        isRainyMode
          ? 'bg-gradient-to-b from-[#E5ECF7] via-[#F4F6FA] to-[#F4F6FA]'
          : 'bg-gradient-to-b from-[#FDF4E2] via-[#F6FAF9] to-[#F6FAF9]'
      }`}
    >
      {/* Subtle Ambient Atmospheric Glow & Editorial Micro-Dot Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[440px] overflow-hidden"
      >
        <div className="bg-editorial-dots absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black_35%,transparent_100%)]" />
        <div
          className={`absolute -top-24 right-[-8%] h-80 w-80 rounded-full blur-3xl transition-colors duration-700 sm:h-[420px] sm:w-[420px] ${
            isRainyMode ? 'bg-[#3B5B8C]/18' : 'bg-amber-300/25'
          }`}
        />
        <div
          className={`absolute top-12 left-[-10%] h-72 w-72 rounded-full blur-3xl transition-colors duration-700 sm:h-96 sm:w-96 ${
            isRainyMode ? 'bg-sky-300/20' : 'bg-[#0F766E]/14'
          }`}
        />
      </div>

      {/* Three-Zone Top Bar Contract */}
      <header
        className={`safe-pt sticky top-0 z-30 border-b backdrop-blur-lg transition-colors duration-300 ${
          isRainyMode
            ? 'border-slate-200/80 bg-[#F4F6FA]/85 shadow-[0_1px_12px_-6px_rgba(15,23,42,0.12)]'
            : 'border-slate-200/75 bg-[#F6FAF9]/85 shadow-[0_1px_12px_-6px_rgba(15,23,42,0.10)]'
        }`}
      >
        <div className="mx-auto flex h-15 max-w-6xl items-center justify-between gap-4 px-4 sm:h-16 sm:gap-8 sm:px-6 lg:px-8">
          <a
            href="#planner"
            aria-label="看天去旅行首頁"
            className="rounded-xl transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 shrink-0"
          >
            <BrandLogo isRainyMode={isRainyMode} size="md" showSubtitle />
          </a>

          <nav
            aria-label="主導覽"
            className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex"
          >
            <a
              href="#planner"
              className="py-1 transition-colors hover:text-slate-950 hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              天氣設定
            </a>
            <a
              href="#explore-tabs"
              onClick={() => setActiveTab('spots')}
              className="py-1 transition-colors hover:text-slate-950 hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              景點探索
            </a>
            <a
              href="#explore-tabs"
              onClick={() => setActiveTab('foods')}
              className="py-1 transition-colors hover:text-slate-950 hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              美食推薦
            </a>
            <a
              href="#explore-tabs"
              onClick={() => setActiveTab('day-trip')}
              className="py-1 transition-colors hover:text-slate-950 hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              一日遊排程
            </a>
            <a
              href="#explore-tabs"
              onClick={() => setActiveTab('multi-day')}
              className="py-1 transition-colors hover:text-slate-950 hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              多日跨區遊
            </a>
            <a
              href="#cities"
              className="py-1 transition-colors hover:text-slate-950 hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              全台速覽
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {!isStandalone && (
              <button
                type="button"
                onClick={handleInstallAppClick}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 sm:px-3.5 sm:text-sm ${
                  isRainyMode
                    ? 'border-[#3B5B8C]/25 bg-[#3B5B8C]/8 text-[#2E4973] hover:bg-[#3B5B8C]/14 focus-visible:ring-[#3B5B8C]'
                    : 'border-[#0F766E]/25 bg-[#0F766E]/8 text-[#0F766E] hover:bg-[#0F766E]/14 focus-visible:ring-[#0F766E]'
                }`}
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>安裝 App</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-xs font-medium text-slate-800 shadow-xs transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 sm:px-4 sm:text-sm"
            >
              <Bookmark className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>
                今日行程
                {savedSpots.length > 0 && (
                  <span className="ml-1 font-mono tabular-nums text-slate-500">
                    ({savedSpots.length})
                  </span>
                )}
              </span>
            </button>
          </div>
        </div>
      </header>

      {inAppBrowser.isInApp && !isInAppBannerDismissed && (
        <div
          role="status"
          className="relative z-20 border-b border-amber-200/90 bg-amber-50/95 px-4 py-2.5 text-xs font-medium text-amber-950"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="flex items-start gap-2 sm:items-center">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 sm:mt-0"
                aria-hidden="true"
              />
              <span className="leading-relaxed">
                偵測到 {inAppBrowser.appName} 內建瀏覽器：建議改用 Safari / Chrome 開啟，以確保行程存檔與匯出功能正常。
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsInAppBannerDismissed(true)}
              aria-label="關閉瀏覽器建議提示"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-amber-700 transition-colors hover:bg-amber-200/60 hover:text-amber-950"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {isOffline && (
        <div
          role="status"
          className="relative z-20 border-b border-amber-200/80 bg-amber-50/95 px-4 py-2 text-center text-xs font-medium text-amber-900"
        >
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
            <span>目前為離線模式 · 正在使用已快取的天氣與景點資料</span>
          </span>
        </div>
      )}

      <main className="relative z-10 mx-auto max-w-6xl px-4 pb-20 pt-7 sm:px-6 sm:pb-24 sm:pt-14 lg:px-8">
        {/* Hero & Interactive Weather Control Panel */}
        <section id="planner" className="scroll-mt-20 sm:scroll-mt-24">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/80 px-3 py-1 text-xs font-medium tracking-wide text-slate-600 shadow-2xs backdrop-blur-xs">
              {renderWeatherIcon('h-3.5 w-3.5')}
              <span>全台灣 22 縣市旅遊規劃 · 晴雨自動切換指南</span>
            </p>
            <h1 className="mt-3.5 font-serif text-[clamp(1.85rem,3.8vw,3.1rem)] font-bold leading-[1.2] tracking-tight text-slate-900 [text-wrap:balance] sm:mt-4">
              看天氣，挑一趟剛剛好的台灣小旅行
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:mt-4 sm:text-base">
              選擇目的地自動帶入中央氣象署未來 7 天預報（近 3 天逐 3 小時精細時段＋第 4–7 天日夜趨勢），一鍵查看本週末天氣，依降雨機率智慧切換晴天戶外與雨天室內備案。
            </p>
          </div>

          <div
            className={`mt-6 overflow-hidden rounded-3xl border bg-white/95 shadow-[0_16px_44px_-22px_rgba(15,23,42,0.16)] backdrop-blur-sm transition-colors duration-300 sm:mt-8 ${
              isRainyMode ? 'border-[#3B5B8C]/20' : 'border-[#0F766E]/20'
            }`}
          >
            <div
              aria-hidden="true"
              className={`h-1 w-full transition-colors duration-500 ${
                isRainyMode
                  ? 'bg-gradient-to-r from-[#3B5B8C] via-[#5A7EB2] to-[#93C5FD]'
                  : 'bg-gradient-to-r from-[#0F766E] via-[#14B8A6] to-[#F59E0B]'
              }`}
            />
            <div className="p-5 sm:p-8">
            <div className="grid grid-cols-1 gap-6 sm:gap-8 lg:grid-cols-12 lg:items-end">
              {/* Control 1: 22 Counties/Cities Grouped Dropdown */}
              <div className="lg:col-span-4">
                <label
                  htmlFor="city-select"
                  className="block text-sm font-semibold text-slate-800"
                >
                  台灣 22 縣市
                </label>
                <div className="relative mt-2">
                  <select
                    id="city-select"
                    value={selectedCityId}
                    onChange={(e) => handleCityChange(e.target.value as CityId)}
                    className="min-h-[48px] w-full appearance-none rounded-xl border border-slate-200 bg-[#F8FAFB] py-3 pr-11 pl-4 text-base font-medium text-slate-900 transition-colors hover:border-slate-300 focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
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
                    className="pointer-events-none absolute top-1/2 right-3.5 h-5 w-5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-500">
                  {currentCity.shortNote}
                </p>
              </div>

              {/* Control 2: Rainfall Probability Slider (0-100%) */}
              <div className="lg:col-span-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="rain-slider"
                      className="text-sm font-semibold text-slate-800"
                    >
                      降雨機率
                    </label>
                    {hasLiveWeather && isManualOverride ? (
                      <>
                        <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          目前為手動模擬
                        </span>
                        <button
                          type="button"
                          onClick={handleResetToLiveWeather}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                            isRainyMode
                              ? 'border-[#3B5B8C]/30 bg-[#3B5B8C]/10 text-[#3B5B8C] hover:bg-[#3B5B8C]/15 focus-visible:ring-[#3B5B8C]'
                              : 'border-[#0F766E]/30 bg-[#0F766E]/10 text-[#0F766E] hover:bg-[#0F766E]/15 focus-visible:ring-[#0F766E]'
                          }`}
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>切回即時天氣</span>
                        </button>
                      </>
                    ) : hasLiveWeather ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/80 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                          aria-hidden="true"
                        />
                        <span>氣象署即時預報</span>
                      </span>
                    ) : weatherStatus === 'loading' ? (
                      <span className="text-[11px] font-medium text-slate-400">
                        讀取即時氣象中…
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        目前為手動模擬
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {renderWeatherIcon('h-4 w-4')}
                    <span
                      className={`text-xs font-semibold ${
                        isRainyMode ? 'text-[#3B5B8C]' : 'text-[#0F766E]'
                      }`}
                    >
                      {isRainyMode ? '雨天室內備案' : '晴天戶外景點'}
                    </span>
                    <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
                      {rainChance}%
                    </span>
                  </div>
                </div>

                <div className="relative mt-4 pb-1 pt-1">
                  {/* 50% Switch Threshold Tick */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 left-1/2 h-4 w-px -translate-x-1/2 bg-slate-300"
                  />
                  <input
                    id="rain-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={rainChance}
                    onChange={(e) => handleRainChanceChange(Number(e.target.value))}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={rainChance}
                    aria-valuetext={`降雨機率 ${rainChance}%，目前顯示${
                      isRainyMode ? '雨天室內備案景點' : '戶外景點'
                    }`}
                    className="rain-slider relative z-10 block h-2.5 w-full sm:h-2"
                    style={{
                      color: accentColorHex,
                      background: sliderTrackBackground,
                      borderRadius: '9999px',
                    }}
                  />
                </div>

                <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                  <button
                    type="button"
                    onClick={() => handleRainChanceChange(0)}
                    className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg px-1.5 py-1 tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                      rainChance === 0
                        ? 'font-semibold text-[#0F766E]'
                        : 'hover:text-slate-900'
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                    <span>0% 晴朗</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRainChanceChange(50)}
                    className={`inline-flex min-h-[38px] items-center rounded-lg px-2 py-1 font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B5B8C] ${
                      rainChance === 50
                        ? 'font-semibold text-[#3B5B8C]'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    50% 切換線
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRainChanceChange(100)}
                    className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg px-1.5 py-1 tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B5B8C] ${
                      rainChance === 100
                        ? 'font-semibold text-[#3B5B8C]'
                        : 'hover:text-slate-900'
                    }`}
                  >
                    <CloudRain className="h-3.5 w-3.5 text-[#3B5B8C]" aria-hidden="true" />
                    <span>100% 大雨</span>
                  </button>
                </div>
              </div>

              {/* Control 3: Random Featured Spot CTA */}
              <div className="flex flex-col justify-end lg:col-span-3">
                <button
                  type="button"
                  onClick={handleDrawRandomSpot}
                  disabled={isDrawing || visibleSpots.length === 0}
                  className={`inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-60 ${
                    isRainyMode
                      ? 'bg-[#3B5B8C] hover:bg-[#2E4973] focus-visible:ring-[#3B5B8C]'
                      : 'bg-[#0F766E] hover:bg-[#115E59] focus-visible:ring-[#0F766E]'
                  }`}
                >
                  <Shuffle
                    className={`h-4 w-4 ${isDrawing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>隨機抽今日主打景點</span>
                </button>
                <p className="mt-2 text-center text-xs text-slate-500 lg:text-left">
                  從目前 {currentCity.name}
                  {isRainyMode ? '室內備案' : '戶外名單'}抽出一位主角
                </p>
              </div>
            </div>

            {/* 7-Day Date Strip + Weekend/Holiday Quick Select + Adaptive 3h/12h Slot Switcher */}
            {hasLiveWeather && currentDays.length > 0 && (
              <ForecastTimeline
                days={currentDays}
                selectedDayIndex={selectedDayIndex}
                selectedSlotIndex={selectedSlotIndex}
                selectedPeriodPart={selectedPeriodPart}
                holidayBlock={holidayBlock}
                isRainyMode={isRainyMode}
                onSelectDay={handleDayChange}
                onSelectHolidayBlock={handleSelectHolidayBlock}
                onSelectSlot={handleSlotChange}
                onSelectPeriodPart={handlePeriodPartChange}
              />
            )}

            {/* Expressive Weather Status Summary Row */}
            <div className="mt-5 flex flex-col gap-4 border-t border-slate-100 pt-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors duration-300 ${
                    isRainyMode ? 'bg-[#3B5B8C]/10' : 'bg-amber-50'
                  }`}
                >
                  {renderWeatherIcon('h-5 w-5')}
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {guidance.statusLabel}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                    {guidance.subline}
                  </p>
                </div>
              </div>

              {hasLiveWeather && activeSnapshot ? (
                <div className="flex flex-col gap-1.5 rounded-xl border border-slate-200/80 bg-[#F8FAFB] px-3.5 py-2.5 text-xs text-slate-700 lg:shrink-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <span>{currentCity.name}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span>{activeSnapshot.wx}</span>
                    </div>
                    <div className="inline-flex items-center gap-1 font-mono font-medium tabular-nums text-slate-700">
                      <Thermometer className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      <span>{activeSnapshot.tempDisplay}</span>
                    </div>
                    {activeSnapshot.isPopEstimated ? (
                      <span className="text-[11px] text-slate-500">
                        降雨機率無資料（依天氣推估）
                      </span>
                    ) : isManualOverride ? (
                      <span className="font-mono tabular-nums text-slate-500">
                        即時預報 {activeSnapshot.pop}%
                      </span>
                    ) : null}
                  </div>
                  {(formattedForecastPeriod || formattedUpdatedAt) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      {formattedForecastPeriod && (
                        <div className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                          <span>預報時段：{formattedForecastPeriod}</span>
                        </div>
                      )}
                      {formattedUpdatedAt && (
                        <span
                          className="tabular-nums text-slate-400"
                          title={`中央氣象署資料更新時間：${rawUpdatedAt}`}
                        >
                          更新 {formattedUpdatedAt}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ) : weatherStatus !== 'loading' ? (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 lg:shrink-0"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                    <span>
                      {weatherStatus === 'error'
                        ? '暫時無法取得即時天氣，已切換為手動模式'
                        : `暫時無法取得${currentCity.name}即時天氣，已切換為手動模式`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleRetryWeatherFetch}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300/80 bg-white px-2.5 py-1 font-semibold text-amber-900 transition-colors hover:bg-amber-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>重新載入</span>
                  </button>
                </div>
              ) : null}
            </div>
            </div>
          </div>
        </section>

        {/* Randomly Picked Daily Featured Spotlight */}
        {featuredSpot && (
          <div ref={spotlightSectionRef} className="mt-8 scroll-mt-20 sm:mt-10 sm:scroll-mt-24">
            <FeaturedSpotlight
              spot={featuredSpot}
              isDrawing={isDrawing}
              isSaved={savedSpotIds.includes(featuredSpot.id)}
              rainChance={rainChance}
              onDrawAgain={handleDrawRandomSpot}
              onToggleSave={handleToggleSave}
              onClose={() => setFeaturedSpotId(null)}
            />
          </div>
        )}

        {/* Primary Feature Switcher: 景點探索 | 美食推薦 | 一日遊排程 | 多日跨區遊 */}
        <div
          id="explore-tabs"
          className="mt-8 scroll-mt-20 sm:mt-12 sm:scroll-mt-24"
        >
          <div
            role="tablist"
            aria-label="切換探索模式"
            className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200/90 bg-white/90 p-1.5 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.18)] backdrop-blur-xs sm:inline-grid sm:w-auto sm:grid-cols-4"
          >
            {(
              [
                { id: 'spots' as const, label: '景點探索', icon: 'spots' as const },
                { id: 'foods' as const, label: '美食推薦', icon: 'foods' as const },
                { id: 'day-trip' as const, label: '一日遊排程', icon: 'day-trip' as const },
                { id: 'multi-day' as const, label: '多日跨區遊', icon: 'multi-day' as const },
              ] as const
            ).map((tab) => {
              const isTabActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isTabActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap sm:px-5 sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                    isTabActive
                      ? isRainyMode
                        ? 'bg-[#3B5B8C] text-white shadow-xs focus-visible:ring-[#3B5B8C]'
                        : 'bg-[#0F766E] text-white shadow-xs focus-visible:ring-[#0F766E]'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 focus-visible:ring-[#0F766E]'
                  }`}
                >
                  {tab.icon === 'spots' ? (
                    <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : tab.icon === 'foods' ? (
                    <Utensils className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : tab.icon === 'day-trip' ? (
                    <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab 1: Main Attraction Cards Grid */}
        {activeTab === 'spots' && (
        <section id="spots" className="mt-6 scroll-mt-20 sm:mt-8 sm:scroll-mt-24">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200/80 pb-5 md:flex-row md:items-end">
            <div>
              <p
                className={`inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold tracking-wide ${
                  isRainyMode
                    ? 'text-[#3B5B8C]'
                    : recommendationTier === 'mixed'
                      ? 'text-amber-700'
                      : 'text-[#0F766E]'
                }`}
              >
                {renderWeatherIcon('h-3.5 w-3.5')}
                <span>
                  {recommendationTier === 'rainy'
                    ? `降雨機率 ${rainChance}%（≥ 50%）· 優先顯示室內／雨備景點`
                    : recommendationTier === 'sunny'
                      ? `降雨機率 ${rainChance}%（< 30%）· 優先推薦戶外景點`
                      : `降雨機率 ${rainChance}%（30–49%）· 戶外優先，建議備傘`}
                </span>
                {hasLiveWeather && activeSnapshot && (
                  <span className="font-normal text-slate-400">
                    · 依 {activeSnapshot.timeLabel} 時段排序
                  </span>
                )}
              </p>
              <h2 className="mt-1.5 font-serif text-2xl font-bold text-slate-900 sm:text-3xl">
                {currentCity.name}・{isRainyMode ? '雨天室內備案' : '晴天戶外景點'}
              </h2>
              <p className="mt-1.5 text-sm text-slate-600">{guidance.headline}</p>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
              <div className="flex items-center justify-between gap-3 text-xs text-slate-500 sm:justify-end">
                <span className="tabular-nums">共 {visibleSpots.length} 個精選景點</span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => handleRainChanceChange(isRainyMode ? 20 : 70)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 transition-colors hover:text-slate-950 hover:decoration-slate-500 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                >
                  {isRainyMode ? (
                    <>
                      <Sun className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                      <span>改看晴天戶外版</span>
                    </>
                  ) : (
                    <>
                      <CloudRain className="h-3.5 w-3.5 text-[#3B5B8C]" aria-hidden="true" />
                      <span>預覽雨天室內備案</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 sm:min-h-[40px] sm:w-auto"
              >
                <Plus className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>新增私房景點</span>
              </button>
            </div>
          </div>

          {statusNotice && (
            <div
              role="status"
              aria-live="polite"
              className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 sm:mt-6"
            >
              <div className="flex items-center gap-2">
                <Check
                  className={`h-4 w-4 shrink-0 ${
                    isRainyMode ? 'text-[#3B5B8C]' : 'text-[#0F766E]'
                  }`}
                  aria-hidden="true"
                />
                <span>{statusNotice}</span>
              </div>
              <div className="flex items-center gap-2">
                {deletedSpotBackup && (
                  <button
                    type="button"
                    onClick={handleUndoDeleteCustomSpot}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>復原刪除</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setStatusNotice(null);
                    setDeletedSpotBackup(null);
                  }}
                  aria-label="關閉提示訊息"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {spotsStatus === 'error' && (
            <div
              role="status"
              className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/75 px-4 py-3 text-sm text-amber-900 sm:mt-6"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                <span>暫時無法載入完整景點清單，你仍可新增或瀏覽自己的私房景點。</span>
              </div>
              <button
                type="button"
                onClick={() => setSpotsReloadKey((prev) => prev + 1)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-300/80 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>重新載入</span>
              </button>
            </div>
          )}

          {visibleSpots.length > 0 && (
            <div className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-sm">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={spotSearchQuery}
                  onChange={(e) => {
                    setSpotSearchQuery(e.target.value);
                    setVisibleSpotLimit(12);
                  }}
                  placeholder={`搜尋${currentCity.name}景點名稱、區域或類型…`}
                  aria-label={`搜尋${currentCity.name}景點`}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white py-2 pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                />
                {spotSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setSpotSearchQuery('')}
                    aria-label="清除景點搜尋"
                    className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="text-xs tabular-nums text-slate-500">
                {spotSearchQuery.trim()
                  ? `符合「${spotSearchQuery.trim()}」共 ${filteredVisibleSpots.length} 個景點`
                  : `顯示 ${displayedSpots.length} / ${filteredVisibleSpots.length} 個景點`}
              </p>
            </div>
          )}

          {spotsStatus === 'loading' && visibleSpots.length === 0 ? (
            <div
              aria-live="polite"
              className="mt-6 grid grid-cols-1 gap-5 sm:mt-8 sm:gap-6 md:grid-cols-3"
            >
              {[0, 1, 2].map((skeletonIdx) => (
                <div
                  key={skeletonIdx}
                  className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white"
                >
                  <div className="aspect-[16/10] animate-pulse bg-slate-100 sm:aspect-[4/3]" />
                  <div className="space-y-3 p-5 sm:p-6">
                    <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
                    <div className="h-5 w-3/4 animate-pulse rounded bg-slate-100" />
                    <div className="space-y-2 pt-1">
                      <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
                      <div className="h-3 w-5/6 animate-pulse rounded bg-slate-100" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : displayedSpots.length > 0 ? (
            <>
              <div className="mt-5 grid grid-cols-1 gap-5 sm:mt-6 sm:gap-6 md:grid-cols-3">
                {displayedSpots.map((spot) => (
                  <SpotCard
                    key={spot.id}
                    spot={spot}
                    isFeatured={featuredSpotId === spot.id}
                    isSaved={savedSpotIds.includes(spot.id)}
                    onSelect={(item) => setActiveDetailSpot(item)}
                    onToggleSave={handleToggleSave}
                    onDeleteCustom={handleDeleteCustomSpot}
                  />
                ))}
              </div>

              {filteredVisibleSpots.length > displayedSpots.length && (
                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setVisibleSpotLimit((prev) => prev + 12)}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                      isRainyMode
                        ? 'border-[#3B5B8C]/30 bg-white text-[#3B5B8C] hover:bg-[#3B5B8C]/6 focus-visible:ring-[#3B5B8C]'
                        : 'border-[#0F766E]/30 bg-white text-[#0F766E] hover:bg-[#0F766E]/6 focus-visible:ring-[#0F766E]'
                    }`}
                  >
                    <span>
                      顯示更多景點（還有 {filteredVisibleSpots.length - displayedSpots.length} 個）
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleSpotLimit(filteredVisibleSpots.length)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                  >
                    展開全部 {filteredVisibleSpots.length} 個
                  </button>
                </div>
              )}
            </>
          ) : spotSearchQuery.trim() ? (
            <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white/80 px-6 py-12 text-center sm:mt-8">
              <p className="text-sm font-medium text-slate-700">
                找不到符合「{spotSearchQuery.trim()}」的{currentCity.name}景點
              </p>
              <button
                type="button"
                onClick={() => setSpotSearchQuery('')}
                className="mt-3 inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                清除搜尋條件
              </button>
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white/80 px-6 py-12 text-center sm:mt-8">
              <p className="text-sm font-medium text-slate-700">
                目前{currentCity.name}尚無可顯示的{isRainyMode ? '雨天室內備案' : '晴天戶外景點'}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">
                你可以點擊右上角「新增私房景點」，建立自己的專屬口袋名單。
              </p>
            </div>
          )}
        </section>
        )}

        {/* Tab 2: Local Food Recommendations */}
        {activeTab === 'foods' && (
          <div className="mt-6 sm:mt-8">
            <FoodExplorer
              cityName={currentCity.name}
              foods={foodsData}
              foodsStatus={foodsStatus}
              rainChance={rainChance}
              isRainyMode={isRainyMode}
              activeSnapshot={activeSnapshot}
              formattedForecastPeriod={formattedForecastPeriod}
              onRetryFoodsFetch={() => setFoodsReloadKey((prev) => prev + 1)}
            />
          </div>
        )}

        {/* Tab 3: Weather-Aware 4-Stop Day Trip Planner */}
        {activeTab === 'day-trip' && (
          <div className="mt-6 sm:mt-8">
            <DayTripPlanner
              cityId={selectedCityId}
              cityName={currentCity.name}
              selectedDay={selectedDay}
              spots={allSpots}
              foods={foodsData}
              fallbackRainChance={rainChance}
              isRainyMode={isRainyMode}
            />
          </div>
        )}

        {/* Tab 4: Multi-Day Cross-City Planner + Backup */}
        {activeTab === 'multi-day' && (
          <div className="mt-6 sm:mt-8">
            <MultiDayPlanner
              state={multiDayState}
              weatherData={weatherData}
              spots={allSpots}
              foods={foodsData}
              savedSpotIds={savedSpotIds}
              fallbackRainChance={rainChance}
              isRainyMode={isRainyMode}
              onChangeState={setMultiDayState}
              onImportBackup={(nextTrip, importedSavedSpotIds) => {
                setMultiDayState(nextTrip);
                if (importedSavedSpotIds.length > 0) {
                  setSavedSpotIds((prev) =>
                    Array.from(new Set([...prev, ...importedSavedSpotIds]))
                  );
                }
              }}
            />
          </div>
        )}

        {/* Weather-Adaptive Packing & Travel Tips */}
        <section id="tips" className="mt-14 scroll-mt-20 border-t border-slate-200/80 pt-10 sm:mt-20 sm:scroll-mt-24 sm:pt-12">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                {renderWeatherIcon('h-3.5 w-3.5')}
                <span>依降雨機率 {rainChance}% 即時整理</span>
              </p>
              <h2 className="mt-1 font-serif text-xl font-bold text-slate-900 sm:text-2xl">
                今日打包與出行建議
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              滑動上方降雨機率滑桿即可同步更新建議內容
            </p>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 sm:mt-8 sm:gap-8 md:grid-cols-3">
            {guidance.tips.map((tip, idx) => (
              <div key={tip.label} className="space-y-1.5 sm:space-y-2">
                <p className="text-xs font-medium text-slate-400">
                  <span className="font-mono tabular-nums">0{idx + 1}.</span> {tip.label}
                </p>
                <p className="text-sm leading-relaxed text-slate-700">
                  {tip.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Quick 22-City Regional Editorial Switcher */}
        <section id="cities" className="mt-14 scroll-mt-20 border-t border-slate-200/80 pt-10 sm:mt-20 sm:scroll-mt-24 sm:pt-12">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-medium text-slate-500">
                快速切換目的地
                {formattedForecastPeriod && (
                  <span className="ml-1.5 tabular-nums text-slate-400">
                    · 同步顯示 {formattedForecastPeriod} 預報
                  </span>
                )}
              </p>
              <h2 className="mt-1 font-serif text-xl font-bold text-slate-900 sm:text-2xl">
                全台 22 縣市晴雨指南速覽
              </h2>
            </div>

            <div
              role="tablist"
              aria-label="篩選台灣分區"
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: 'all', label: `全部 ${CITIES.length}` },
                  ...REGIONS.map((region) => ({
                    id: region.id,
                    label: region.shortLabel,
                  })),
                ] as const
              ).map((tab) => {
                const isActive = selectedRegionFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setSelectedRegionFilter(tab.id)}
                    className={`min-h-[36px] rounded-full border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                      isActive
                        ? isRainyMode
                          ? 'border-[#3B5B8C] bg-[#3B5B8C] text-white'
                          : 'border-[#0F766E] bg-[#0F766E] text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 divide-y divide-slate-200/70 border-y border-slate-200/70 md:grid-cols-2 md:divide-y-0">
            {filteredOverviewCities.map((city) => {
              const isSelected = city.id === selectedCityId;
              const counts = spotBreakdownByCity.get(city.id) ?? { outdoor: 0, indoor: 0 };
              const cityWeather = findCityWeather(weatherData, city.name);
              const citySnapshot = getActiveForecastSnapshot(
                cityWeather,
                selectedDayIndex,
                selectedSlotIndex,
                selectedPeriodPart
              );
              return (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => {
                    handleCityChange(city.id);
                    document.getElementById('planner')?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'start',
                    });
                  }}
                  className={`flex min-h-[72px] items-start justify-between gap-4 border-b border-slate-200/60 px-3 py-4 text-left transition-colors last:border-b-0 sm:px-4 md:[&:nth-last-child(-n+2)]:border-b-0 md:odd:border-r md:odd:pr-6 md:even:pl-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F766E] ${
                    isSelected
                      ? 'bg-white'
                      : 'hover:bg-white/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <MapPin
                        className={`h-4 w-4 shrink-0 ${
                          isSelected
                            ? isRainyMode
                              ? 'text-[#3B5B8C]'
                              : 'text-[#0F766E]'
                            : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold text-slate-900">
                        {city.name}
                      </span>
                      {isSelected && (
                        <span
                          className={`text-xs font-medium ${
                            isRainyMode ? 'text-[#3B5B8C]' : 'text-[#0F766E]'
                          }`}
                        >
                          目前檢視中
                        </span>
                      )}
                    </div>
                    <p className="mt-1 pl-6 text-xs leading-relaxed text-slate-500">
                      {city.shortNote}
                    </p>
                    {citySnapshot && (
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-6 text-[11px] font-medium text-slate-600 tabular-nums">
                        <span>{citySnapshot.wx}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono">{citySnapshot.tempDisplay}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span
                          className={
                            citySnapshot.pop === null
                              ? 'text-slate-400'
                              : citySnapshot.pop >= 50
                                ? 'text-[#3B5B8C]'
                                : 'text-[#0F766E]'
                          }
                        >
                          {citySnapshot.pop !== null
                            ? `降雨 ${citySnapshot.pop}%`
                            : '降雨 —'}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2 pt-0.5 text-xs tabular-nums text-slate-400">
                    <span className="inline-flex items-center gap-1" title="戶外景點數">
                      <Sun className="h-3 w-3 text-amber-500" aria-hidden="true" />
                      {counts.outdoor}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1" title="室內備案數">
                      <CloudRain className="h-3 w-3 text-[#3B5B8C]" aria-hidden="true" />
                      {counts.indoor}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="safe-pb relative z-10 border-t border-slate-200/80 bg-white/90 backdrop-blur-xs">
        <div className="mx-auto max-w-6xl px-4 py-8 text-xs text-slate-500 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <BrandLogo isRainyMode={isRainyMode} size="sm" />
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                降雨機率 50% 智慧晴雨切換 · 共收錄全台 22 縣市{' '}
                <span className="tabular-nums">{allSpots.length}</span> 個景點
              </span>
            </div>

            <div className="flex items-center gap-4">
              {!isStandalone && (
                <button
                  type="button"
                  onClick={handleInstallAppClick}
                  className="min-h-[40px] font-medium text-slate-600 transition-colors hover:text-slate-950 hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0 sm:min-h-0"
                >
                  加入手機主畫面
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsDrawerOpen(true)}
                className="min-h-[40px] font-medium text-slate-700 transition-colors hover:text-slate-950 hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0 sm:min-h-0"
              >
                檢視已收藏行程（<span className="tabular-nums">{savedSpots.length}</span>）
              </button>
            </div>
          </div>

          <p className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-400">
            晴雨台灣 v2.0｜氣象資料每 3 小時自動更新
          </p>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <PwaInstallModal
        isOpen={isInstallModalOpen}
        isIos={isIos}
        isRainyMode={isRainyMode}
        onClose={() => setIsInstallModalOpen(false)}
      />
      <AddCustomSpotModal
        isOpen={isAddModalOpen}
        defaultCityId={selectedCityId}
        defaultMode={activeMode}
        onClose={() => setIsAddModalOpen(false)}
        onAddSpot={handleAddCustomSpot}
      />

      <SpotDetailModal
        spot={activeDetailSpot}
        isSaved={activeDetailSpot ? savedSpotIds.includes(activeDetailSpot.id) : false}
        onClose={() => setActiveDetailSpot(null)}
        onToggleSave={handleToggleSave}
        onDeleteCustom={handleDeleteCustomSpot}
      />

      <ItineraryDrawer
        isOpen={isDrawerOpen}
        savedSpots={savedSpots}
        onClose={() => setIsDrawerOpen(false)}
        onRemoveSpot={handleRemoveSavedSpot}
        onClearAll={handleClearSavedSpots}
        onSelectSpot={(spot) => setActiveDetailSpot(spot)}
      />
    </div>
  );
}
