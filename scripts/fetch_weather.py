"""Fetch 7-day hybrid weather forecast for all 22 counties/cities in Taiwan from CWA API.

Combines two CWA OpenData endpoints using the existing CWA_API_KEY environment variable:
1. F-D0047-089: 3-day, 3-hour fine-grained county/city forecast
2. F-D0047-091: 1-week, 12-hour county/city trend forecast

Outputs a unified UTF-8 JSON file to public/weather_v2.json with city names normalized
to match public/spots.json (using "台" instead of "臺").
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

try:
    import requests
except ImportError:  # pragma: no cover - fallback when running in stdlib-only environment
    requests = None  # type: ignore[assignment]

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover - fallback when python-dotenv is absent
    load_dotenv = None  # type: ignore[assignment]

API_3H_URL = "https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-D0047-089"
API_12H_URL = "https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-D0047-091"
EXPECTED_CITY_COUNT = 22
FORECAST_DAYS = 7
FINE_GRANULARITY_DAYS = 3
TAIWAN_TZ = timezone(timedelta(hours=8))

PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = PROJECT_ROOT / ".env"
OUTPUT_PATH = PROJECT_ROOT / "public" / "weather_v2.json"
SPOTS_PATH = PROJECT_ROOT / "public" / "spots.json"

WEEKDAY_LABELS = ("週一", "週二", "週三", "週四", "週五", "週六", "週日")
EMPTY_TOKENS = {"", "-", "--", "—", "n/a", "na", "null", "none"}

# Official Taiwan national holidays & makeup holidays (行政院人事行政總處 115–116 年辦公日曆表)
TAIWAN_NATIONAL_HOLIDAYS: dict[str, str] = {
    # 2026（民國 115 年）
    "2026-01-01": "元旦",
    "2026-02-15": "小年夜",
    "2026-02-16": "農曆除夕",
    "2026-02-17": "春節初一",
    "2026-02-18": "春節初二",
    "2026-02-19": "春節初三",
    "2026-02-20": "春節補假",
    "2026-02-27": "和平紀念日補假",
    "2026-02-28": "和平紀念日",
    "2026-04-03": "兒童節補假",
    "2026-04-04": "兒童節",
    "2026-04-05": "清明節",
    "2026-04-06": "清明節補假",
    "2026-05-01": "勞動節",
    "2026-06-19": "端午節",
    "2026-09-25": "中秋節",
    "2026-09-28": "教師節",
    "2026-10-09": "國慶日補假",
    "2026-10-10": "國慶日",
    "2026-10-25": "光復節",
    "2026-10-26": "光復節補假",
    "2026-12-25": "行憲紀念日",
    # 2027（民國 116 年）
    "2027-01-01": "元旦",
    "2027-02-04": "小年夜",
    "2027-02-05": "農曆除夕",
    "2027-02-06": "春節初一",
    "2027-02-07": "春節初二",
    "2027-02-08": "春節初三",
    "2027-02-09": "春節補假",
    "2027-02-10": "春節補假",
    "2027-02-28": "和平紀念日",
    "2027-03-01": "和平紀念日補假",
    "2027-04-04": "兒童節",
    "2027-04-05": "清明節",
    "2027-04-06": "兒童節補假",
    "2027-04-30": "勞動節補假",
    "2027-05-01": "勞動節",
    "2027-06-09": "端午節",
    "2027-09-15": "中秋節",
    "2027-09-28": "教師節",
    "2027-10-10": "國慶日",
    "2027-10-11": "國慶日補假",
    "2027-10-25": "光復節",
    "2027-12-24": "行憲紀念日補假",
    "2027-12-25": "行憲紀念日",
    "2027-12-31": "元旦補假",
}

FIXED_SOLAR_HOLIDAYS: dict[str, str] = {
    "01-01": "元旦",
    "02-28": "和平紀念日",
    "04-04": "兒童節",
    "05-01": "勞動節",
    "09-28": "教師節",
    "10-10": "國慶日",
    "10-25": "光復節",
    "12-25": "行憲紀念日",
}

COVERED_HOLIDAY_YEARS = {2026, 2027}


def get_taiwan_holiday_name(date_str: str) -> str | None:
    """Return official Taiwan national holiday name for YYYY-MM-DD, or None."""
    if date_str in TAIWAN_NATIONAL_HOLIDAYS:
        return TAIWAN_NATIONAL_HOLIDAYS[date_str]
    match = re.match(r"^(\d{4})-(\d{2}-\d{2})$", date_str)
    if not match:
        return None
    year = int(match.group(1))
    if year in COVERED_HOLIDAY_YEARS:
        return None
    return FIXED_SOLAR_HOLIDAYS.get(match.group(2))


# Standard north-to-south, east, and offshore island ordering, aligned with public/spots.json.
CITY_ORDER = [
    "基隆市",
    "台北市",
    "新北市",
    "桃園市",
    "新竹市",
    "新竹縣",
    "苗栗縣",
    "台中市",
    "彰化縣",
    "南投縣",
    "雲林縣",
    "嘉義市",
    "嘉義縣",
    "台南市",
    "高雄市",
    "屏東縣",
    "宜蘭縣",
    "花蓮縣",
    "台東縣",
    "澎湖縣",
    "金門縣",
    "連江縣",
]


def configure_console_encoding() -> None:
    """Avoid UnicodeEncodeError when printing Traditional Chinese on Windows."""
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8")
            except Exception:
                pass


def normalize_city_name(city_name: str) -> str:
    """Normalize Taiwan county/city names so '臺' aligns with public/spots.json ('台')."""
    return str(city_name or "").strip().replace("臺", "台")


def _load_dotenv_fallback(dotenv_path: Path) -> None:
    """Minimal .env loader used only when python-dotenv is not installed."""
    if not dotenv_path.is_file():
        return
    try:
        for raw_line in dotenv_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
    except OSError:
        pass


def load_api_key(env_path: Path = ENV_PATH) -> str:
    """Load CWA_API_KEY from .env (if present) and process environment."""
    if load_dotenv is not None:
        load_dotenv(dotenv_path=env_path)
    else:
        _load_dotenv_fallback(env_path)

    api_key = os.getenv("CWA_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "找不到環境變數 CWA_API_KEY。請在專案根目錄的 .env 檔案或系統環境變數中設定中央氣象署授權碼。"
        )
    return api_key


def _ci_get(mapping: dict[str, Any], *keys: str) -> Any:
    """Look up the first matching key from a dict (supports PascalCase and camelCase)."""
    for key in keys:
        if key in mapping:
            return mapping[key]
    lower_map = {k.lower(): v for k, v in mapping.items()}
    for key in keys:
        lk = key.lower()
        if lk in lower_map:
            return lower_map[lk]
    return None


def safe_parse_int(value: Any) -> int | None:
    """Safely parse numeric strings/numbers; return None on empty, '-', or invalid inputs."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        if value != value:  # NaN guard
            return None
        return int(round(value))

    text = str(value).strip()
    if text.lower() in EMPTY_TOKENS:
        return None
    cleaned = text.rstrip("%℃°cC ").strip()
    if not cleaned or cleaned.lower() in EMPTY_TOKENS:
        return None
    try:
        return int(round(float(cleaned)))
    except ValueError:
        return None


def safe_parse_pop(value: Any) -> int | None:
    """Safely parse precipitation probability into 0..100 integer, or None if missing."""
    parsed = safe_parse_int(value)
    if parsed is None:
        return None
    return max(0, min(100, parsed))


def safe_parse_str(value: Any) -> str:
    """Return stripped text, turning empty/dash placeholders into ''."""
    if value is None:
        return ""
    text = str(value).strip()
    if text.lower() in EMPTY_TOKENS:
        return ""
    return text


def parse_tw_datetime(timestamp: Any) -> datetime | None:
    """Parse ISO 8601 or 'YYYY-MM-DD HH:MM:SS' timestamp into Taiwan timezone (UTC+8)."""
    if not timestamp:
        return None
    text = str(timestamp).strip()
    if not text:
        return None

    normalized = text.replace(" ", "T")
    if normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"

    try:
        dt = datetime.fromisoformat(normalized)
    except ValueError:
        match = re.match(r"^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)", text)
        if not match:
            return None
        try:
            dt = datetime.fromisoformat(f"{match.group(1)}T{match.group(2)}")
        except ValueError:
            return None

    if dt.tzinfo is None:
        return dt.replace(tzinfo=TAIWAN_TZ)
    return dt.astimezone(TAIWAN_TZ)


def format_tw_iso(dt: datetime) -> str:
    """Format a timezone-aware datetime as Taiwan ISO 8601 string."""
    return dt.astimezone(TAIWAN_TZ).isoformat(timespec="seconds")


def extract_element_value(time_entry: dict[str, Any], preferred_keys: tuple[str, ...]) -> Any:
    """Extract a scalar value from F-D0047 ElementValue (list or dict, PascalCase or camelCase)."""
    raw_values = _ci_get(time_entry, "ElementValue", "elementValue")
    if raw_values is None:
        return None

    candidates: list[dict[str, Any]] = []
    if isinstance(raw_values, list):
        candidates = [item for item in raw_values if isinstance(item, dict)]
    elif isinstance(raw_values, dict):
        candidates = [raw_values]
    else:
        return raw_values

    for item in candidates:
        for key in preferred_keys:
            val = _ci_get(item, key)
            if val is not None:
                return val

    ignored_keys = {"weathercode", "measures", "unit", "comfortindex"}
    for item in candidates:
        for k, v in item.items():
            if k.lower() not in ignored_keys and v is not None:
                return v

    return None


def extract_locations(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Extract Location items from CWA F-D0047 PascalCase/camelCase payload."""
    records = _ci_get(payload, "records", "Records")
    if not isinstance(records, dict):
        return []

    locations_groups = _ci_get(records, "Locations", "locations")
    extracted: list[dict[str, Any]] = []

    if isinstance(locations_groups, list):
        for group in locations_groups:
            if not isinstance(group, dict):
                continue
            loc_list = _ci_get(group, "Location", "location")
            if isinstance(loc_list, list):
                extracted.extend(item for item in loc_list if isinstance(item, dict))
            elif _ci_get(group, "LocationName", "locationName"):
                extracted.append(group)
    elif isinstance(locations_groups, dict):
        loc_list = _ci_get(locations_groups, "Location", "location")
        if isinstance(loc_list, list):
            extracted.extend(item for item in loc_list if isinstance(item, dict))

    if not extracted:
        direct_locations = _ci_get(records, "Location", "location")
        if isinstance(direct_locations, list):
            extracted.extend(item for item in direct_locations if isinstance(item, dict))

    return extracted


def _index_weather_elements(location: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    """Map Chinese/English ElementName -> Time list for one Location."""
    raw_elements = _ci_get(location, "WeatherElement", "weatherElement")
    if not isinstance(raw_elements, list):
        return {}

    indexed: dict[str, list[dict[str, Any]]] = {}
    for element in raw_elements:
        if not isinstance(element, dict):
            continue
        name = safe_parse_str(_ci_get(element, "ElementName", "elementName"))
        times = _ci_get(element, "Time", "time")
        if name and isinstance(times, list):
            indexed[name] = [t for t in times if isinstance(t, dict)]
    return indexed


def _get_first_element(
    elements: dict[str, list[dict[str, Any]]],
    candidate_names: tuple[str, ...],
) -> list[dict[str, Any]]:
    for name in candidate_names:
        if name in elements:
            return elements[name]
    return []


def fetch_cwa_endpoint(url: str, api_key: str, timeout: int = 25) -> dict[str, Any]:
    """Fetch JSON payload from a CWA OpenData endpoint."""
    if requests is not None:
        response = requests.get(
            url,
            params={"Authorization": api_key},
            timeout=timeout,
        )
        response.raise_for_status()
        payload = response.json()
    else:  # pragma: no cover - stdlib fallback
        query = urllib.parse.urlencode({"Authorization": api_key})
        req = urllib.request.Request(f"{url}?{query}", method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = json.loads(resp.read().decode("utf-8"))

    if not isinstance(payload, dict) or str(payload.get("success", "")).lower() != "true":
        raise RuntimeError(f"中央氣象署 API 回傳失敗（success != true）：{url}")

    return payload


def fetch_dual_cwa_forecasts(api_key: str) -> tuple[dict[str, Any], dict[str, Any]]:
    """Call both F-D0047-089 (3-day 3h) and F-D0047-091 (1-week 12h) endpoints."""
    payload_3h = fetch_cwa_endpoint(API_3H_URL, api_key)
    payload_12h = fetch_cwa_endpoint(API_12H_URL, api_key)
    return payload_3h, payload_12h


def _parse_city_3h_slots(location: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    """Parse one county/city from F-D0047-089 into {YYYY-MM-DD: [3h slot dicts]}."""
    elements = _index_weather_elements(location)
    wx_times = _get_first_element(elements, ("天氣現象", "Wx"))
    temp_times = _get_first_element(elements, ("溫度", "T"))
    pop_times = _get_first_element(elements, ("3小時降雨機率", "PoP3h", "6小時降雨機率", "PoP6h"))

    # Parse temperature points (DataTime or StartTime)
    temp_points: list[tuple[datetime, int | None]] = []
    for entry in temp_times:
        dt = parse_tw_datetime(_ci_get(entry, "DataTime", "dataTime", "StartTime", "startTime"))
        if dt is None:
            continue
        temp_val = safe_parse_int(extract_element_value(entry, ("Temperature", "value")))
        temp_points.append((dt, temp_val))

    # Parse PoP intervals (3h or 6h)
    pop_intervals: list[tuple[datetime, datetime, int | None]] = []
    for entry in pop_times:
        start_dt = parse_tw_datetime(_ci_get(entry, "StartTime", "startTime", "DataTime", "dataTime"))
        end_dt = parse_tw_datetime(_ci_get(entry, "EndTime", "endTime"))
        if start_dt is None:
            continue
        if end_dt is None:
            end_dt = start_dt + timedelta(hours=3)
        pop_val = safe_parse_pop(
            extract_element_value(entry, ("ProbabilityOfPrecipitation", "value"))
        )
        pop_intervals.append((start_dt, end_dt, pop_val))

    # Build primary 3-hour slot timeline from 天氣現象 (fallback to PoP or Temperature intervals)
    raw_slots: list[tuple[datetime, datetime, str]] = []
    if wx_times:
        for entry in wx_times:
            start_dt = parse_tw_datetime(_ci_get(entry, "StartTime", "startTime", "DataTime", "dataTime"))
            end_dt = parse_tw_datetime(_ci_get(entry, "EndTime", "endTime"))
            if start_dt is None:
                continue
            if end_dt is None or end_dt <= start_dt:
                end_dt = start_dt + timedelta(hours=3)
            wx_text = safe_parse_str(extract_element_value(entry, ("Weather", "value")))
            raw_slots.append((start_dt, end_dt, wx_text))
    elif pop_intervals:
        for start_dt, end_dt, _ in pop_intervals:
            raw_slots.append((start_dt, end_dt, ""))
    else:
        for dt, _ in temp_points:
            raw_slots.append((dt, dt + timedelta(hours=3), ""))

    def match_temp(start_dt: datetime, end_dt: datetime) -> int | None:
        # 1. Exact start match (preserve explicit None when API sends "" or "-")
        for dt, val in temp_points:
            if dt == start_dt:
                return val
        # 2. Point inside [start_dt, end_dt)
        for dt, val in temp_points:
            if start_dt <= dt < end_dt:
                return val
        # 3. Nearest point strictly within < 3 hours when timestamps are offset
        best_val: int | None = None
        best_diff = timedelta(hours=3)
        for dt, val in temp_points:
            if val is None:
                continue
            diff = abs(dt - start_dt)
            if diff < best_diff:
                best_diff = diff
                best_val = val
        return best_val

    def match_pop(start_dt: datetime, end_dt: datetime) -> int | None:
        # 1. Exact interval match
        for p_start, p_end, val in pop_intervals:
            if p_start == start_dt and p_end == end_dt:
                return val
        # 2. Containing interval (e.g., 6h PoP covering a 3h slot)
        for p_start, p_end, val in pop_intervals:
            if p_start <= start_dt < p_end:
                return val
        # 3. Same start time
        for p_start, _, val in pop_intervals:
            if p_start == start_dt:
                return val
        return None

    slots_by_date: dict[str, list[dict[str, Any]]] = {}
    seen_keys: set[tuple[str, str]] = set()

    for start_dt, end_dt, wx_text in sorted(raw_slots, key=lambda item: item[0]):
        start_iso = format_tw_iso(start_dt)
        end_iso = format_tw_iso(end_dt)
        dedup_key = (start_iso, end_iso)
        if dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)

        date_key = start_dt.date().isoformat()
        label = f"{start_dt.strftime('%H')}-{end_dt.strftime('%H')}"
        slots_by_date.setdefault(date_key, []).append(
            {
                "startTime": start_iso,
                "endTime": end_iso,
                "label": label,
                "temp": match_temp(start_dt, end_dt),
                "pop": match_pop(start_dt, end_dt),
                "wx": wx_text or "多雲",
            }
        )

    return slots_by_date


def _parse_city_12h_periods(location: dict[str, Any]) -> dict[str, dict[str, dict[str, Any] | None]]:
    """Parse one county/city from F-D0047-091 into {YYYY-MM-DD: {'day': ..., 'night': ...}}."""
    elements = _index_weather_elements(location)
    wx_times = _get_first_element(elements, ("天氣現象", "Wx"))
    max_t_times = _get_first_element(elements, ("最高溫度", "MaxT"))
    min_t_times = _get_first_element(elements, ("最低溫度", "MinT"))
    avg_t_times = _get_first_element(elements, ("平均溫度", "溫度", "T"))
    pop_times = _get_first_element(elements, ("12小時降雨機率", "PoP12h"))

    def index_by_interval(
        entries: list[dict[str, Any]],
        preferred_keys: tuple[str, ...],
        parser: Any,
    ) -> dict[tuple[str, str], Any]:
        result: dict[tuple[str, str], Any] = {}
        for entry in entries:
            start_dt = parse_tw_datetime(_ci_get(entry, "StartTime", "startTime", "DataTime", "dataTime"))
            end_dt = parse_tw_datetime(_ci_get(entry, "EndTime", "endTime"))
            if start_dt is None:
                continue
            if end_dt is None:
                end_dt = start_dt + timedelta(hours=12)
            key = (format_tw_iso(start_dt), format_tw_iso(end_dt))
            result[key] = parser(extract_element_value(entry, preferred_keys))
        return result

    wx_map = index_by_interval(wx_times, ("Weather", "value"), safe_parse_str)
    max_t_map = index_by_interval(max_t_times, ("MaxTemperature", "value"), safe_parse_int)
    min_t_map = index_by_interval(min_t_times, ("MinTemperature", "value"), safe_parse_int)
    avg_t_map = index_by_interval(avg_t_times, ("Temperature", "value"), safe_parse_int)
    pop_map = index_by_interval(pop_times, ("ProbabilityOfPrecipitation", "value"), safe_parse_pop)

    all_keys = sorted(
        set(wx_map) | set(max_t_map) | set(min_t_map) | set(avg_t_map) | set(pop_map)
    )

    periods_by_date: dict[str, dict[str, dict[str, Any] | None]] = {}
    early_night_dates: set[str] = set()

    for start_iso, end_iso in all_keys:
        start_dt = parse_tw_datetime(start_iso)
        if start_dt is None:
            continue

        date_key = start_dt.date().isoformat()
        day_bucket = periods_by_date.setdefault(date_key, {"day": None, "night": None})

        min_temp = min_t_map.get((start_iso, end_iso))
        max_temp = max_t_map.get((start_iso, end_iso))
        avg_temp = avg_t_map.get((start_iso, end_iso))
        if min_temp is None and avg_temp is not None:
            min_temp = avg_temp
        if max_temp is None and avg_temp is not None:
            max_temp = avg_temp

        period_obj = {
            "startTime": start_iso,
            "endTime": end_iso,
            "minTemp": min_temp,
            "maxTemp": max_temp,
            "pop": pop_map.get((start_iso, end_iso)),
            "wx": wx_map.get((start_iso, end_iso)) or "多雲",
        }

        if 6 <= start_dt.hour < 18:
            day_bucket["day"] = period_obj
        elif start_dt.hour >= 18:
            day_bucket["night"] = period_obj
            early_night_dates.discard(date_key)
        else:
            # 00:00–06:00 early morning slot: use as night only if evening slot not set yet
            if day_bucket["night"] is None:
                day_bucket["night"] = period_obj
                early_night_dates.add(date_key)

    return periods_by_date


def _pick_summary_wx_from_slots(slots: list[dict[str, Any]]) -> str:
    """Pick a concise representative weather label for a 3-hour-granularity day."""
    if not slots:
        return "多雲"

    # Prefer daytime slots (09-18) so daily icon/summary reflects outing hours
    daytime_slots = []
    for slot in slots:
        start_dt = parse_tw_datetime(slot.get("startTime"))
        if start_dt is not None and 9 <= start_dt.hour < 18:
            daytime_slots.append(slot)
    pool = daytime_slots or slots

    # If any slot in the pool has >= 50% rain chance, surface the wettest slot's wx
    rainy_candidates = [s for s in pool if isinstance(s.get("pop"), int) and s["pop"] >= 50]
    if rainy_candidates:
        wettest = max(rainy_candidates, key=lambda s: s["pop"])
        if wettest.get("wx"):
            return str(wettest["wx"])

    wx_values = [str(s["wx"]) for s in pool if s.get("wx")]
    if not wx_values:
        return "多雲"
    return Counter(wx_values).most_common(1)[0][0]


def _build_city_days(
    slots_by_date: dict[str, list[dict[str, Any]]],
    periods_by_date: dict[str, dict[str, dict[str, Any] | None]],
    max_days: int = FORECAST_DAYS,
) -> list[dict[str, Any]]:
    """Merge 3-day 3h slots and 7-day 12h periods into a unified 7-day forecast array."""
    all_dates = sorted(set(slots_by_date) | set(periods_by_date))
    if not all_dates:
        return []

    selected_dates = all_dates[:max_days]
    days: list[dict[str, Any]] = []

    for idx, date_str in enumerate(selected_dates):
        date_obj = datetime.strptime(date_str, "%Y-%m-%d").date()
        weekday_idx = date_obj.weekday()
        weekday = WEEKDAY_LABELS[weekday_idx]
        is_weekend = weekday_idx in (5, 6)
        holiday_name = get_taiwan_holiday_name(date_str)
        is_holiday = is_weekend or (holiday_name is not None)

        day_slots = slots_by_date.get(date_str) or []
        day_periods = periods_by_date.get(date_str) or {"day": None, "night": None}
        day_p = day_periods.get("day")
        night_p = day_periods.get("night")

        period_min_temps = [p["minTemp"] for p in (day_p, night_p) if p and p.get("minTemp") is not None]
        period_max_temps = [p["maxTemp"] for p in (day_p, night_p) if p and p.get("maxTemp") is not None]
        period_pops = [p["pop"] for p in (day_p, night_p) if p and p.get("pop") is not None]

        use_3h = idx < FINE_GRANULARITY_DAYS and len(day_slots) > 0

        if use_3h:
            slot_temps = [s["temp"] for s in day_slots if s.get("temp") is not None]
            slot_pops = [s["pop"] for s in day_slots if s.get("pop") is not None]

            min_temp = min(slot_temps) if slot_temps else (min(period_min_temps) if period_min_temps else None)
            max_temp = max(slot_temps) if slot_temps else (max(period_max_temps) if period_max_temps else None)
            max_pop = max(slot_pops) if slot_pops else (max(period_pops) if period_pops else None)
            summary_wx = _pick_summary_wx_from_slots(day_slots)

            days.append(
                {
                    "date": date_str,
                    "weekday": weekday,
                    "isWeekend": is_weekend,
                    "isHoliday": is_holiday,
                    "holidayName": holiday_name,
                    "minTemp": min_temp,
                    "maxTemp": max_temp,
                    "maxPop": max_pop,
                    "summaryWx": summary_wx,
                    "granularity": "3h",
                    "slots": day_slots,
                }
            )
        else:
            all_period_temps = period_min_temps + period_max_temps
            min_temp = min(period_min_temps) if period_min_temps else (min(all_period_temps) if all_period_temps else None)
            max_temp = max(period_max_temps) if period_max_temps else (max(all_period_temps) if all_period_temps else None)
            max_pop = max(period_pops) if period_pops else None
            summary_wx = (
                (day_p.get("wx") if day_p and day_p.get("wx") else None)
                or (night_p.get("wx") if night_p and night_p.get("wx") else None)
                or "多雲"
            )

            days.append(
                {
                    "date": date_str,
                    "weekday": weekday,
                    "isWeekend": is_weekend,
                    "isHoliday": is_holiday,
                    "holidayName": holiday_name,
                    "minTemp": min_temp,
                    "maxTemp": max_temp,
                    "maxPop": max_pop,
                    "summaryWx": summary_wx,
                    "granularity": "12h",
                    "periods": {
                        "day": day_p,
                        "night": night_p,
                    },
                }
            )

    return days


def build_weather_v2_dataset(
    payload_3h: dict[str, Any],
    payload_12h: dict[str, Any],
    updated_at: str | None = None,
) -> dict[str, Any]:
    """Merge raw F-D0047-089 and F-D0047-091 payloads into public/weather_v2.json structure."""
    locations_3h = extract_locations(payload_3h)
    locations_12h = extract_locations(payload_12h)

    if not locations_3h and not locations_12h:
        raise RuntimeError("中央氣象署 F-D0047 API 未回傳任何縣市天氣資料。")

    slots_by_city: dict[str, dict[str, list[dict[str, Any]]]] = {}
    for loc in locations_3h:
        raw_name = _ci_get(loc, "LocationName", "locationName")
        city_name = normalize_city_name(raw_name)
        if not city_name:
            continue
        slots_by_city[city_name] = _parse_city_3h_slots(loc)

    periods_by_city: dict[str, dict[str, dict[str, dict[str, Any] | None]]] = {}
    for loc in locations_12h:
        raw_name = _ci_get(loc, "LocationName", "locationName")
        city_name = normalize_city_name(raw_name)
        if not city_name:
            continue
        periods_by_city[city_name] = _parse_city_12h_periods(loc)

    all_city_names = set(slots_by_city) | set(periods_by_city)
    if len(all_city_names) != EXPECTED_CITY_COUNT:
        raise RuntimeError(
            f"預期取得 {EXPECTED_CITY_COUNT} 個縣市資料，但實際取得 {len(all_city_names)} 個。"
        )

    timestamp = updated_at or datetime.now(TAIWAN_TZ).isoformat(timespec="seconds")

    ordered_cities: dict[str, dict[str, Any]] = {}
    for city_name in CITY_ORDER:
        if city_name in all_city_names:
            days = _build_city_days(
                slots_by_city.get(city_name, {}),
                periods_by_city.get(city_name, {}),
            )
            ordered_cities[city_name] = {
                "locationName": city_name,
                "days": days,
            }

    for city_name in sorted(all_city_names):
        if city_name not in ordered_cities:
            days = _build_city_days(
                slots_by_city.get(city_name, {}),
                periods_by_city.get(city_name, {}),
            )
            ordered_cities[city_name] = {
                "locationName": city_name,
                "days": days,
            }

    return {
        "updatedAt": timestamp,
        "source": "中央氣象署 F-D0047-089（3天逐3小時）＋ F-D0047-091（1週逐12小時）",
        "totalCities": len(ordered_cities),
        "cities": ordered_cities,
    }


def write_weather_json(dataset: dict[str, Any], output_path: Path | None = None) -> None:
    """Write weather dataset to UTF-8 JSON file, creating parent directories if needed."""
    target = output_path or OUTPUT_PATH
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("w", encoding="utf-8", newline="\n") as fp:
        json.dump(dataset, fp, ensure_ascii=False, indent=2)
        fp.write("\n")


def main() -> int:
    configure_console_encoding()
    try:
        api_key = load_api_key()
        payload_3h, payload_12h = fetch_dual_cwa_forecasts(api_key)
        dataset = build_weather_v2_dataset(payload_3h, payload_12h)
        write_weather_json(dataset)
    except Exception as exc:
        if requests is not None and isinstance(exc, requests.RequestException):
            print(f"[錯誤] 呼叫中央氣象署 API 失敗：{exc.__class__.__name__}", file=sys.stderr)
        elif isinstance(exc, urllib.error.URLError):
            print(f"[錯誤] 呼叫中央氣象署 API 失敗：{exc.__class__.__name__}", file=sys.stderr)
        else:
            print(f"[錯誤] {exc}", file=sys.stderr)
        return 1

    print(
        f"成功更新全台 {dataset['totalCities']} 縣市 7 天混合氣象預報 -> {OUTPUT_PATH}"
    )
    print(f"更新時間（台灣時間）：{dataset['updatedAt']}")
    for sample_city in ("台北市", "台中市", "高雄市", "花蓮縣"):
        city_data = dataset["cities"].get(sample_city)
        if not city_data:
            continue
        days = city_data.get("days", [])
        summary = " ｜ ".join(
            f"{d['date'][5:]}({d['weekday']}) {d['minTemp'] if d['minTemp'] is not None else '-'}–{d['maxTemp'] if d['maxTemp'] is not None else '-'}°C "
            f"{d['maxPop'] if d['maxPop'] is not None else '-'}%[{d['granularity']}]"
            for d in days[:4]
        )
        print(f"  - {sample_city}（共 {len(days)} 天）：{summary}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
