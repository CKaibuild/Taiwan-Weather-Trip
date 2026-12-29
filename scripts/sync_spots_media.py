"""Dual-track attraction photo enrichment & 1,000+ spot expansion pipeline (Plan B).

Combines three open, legal, zero-key sources into public/spots.json:
1. Curated editorial baseline (440 spots from scripts/spots_parts/*, 22 cities x 20).
2. Track 1 — Taiwan Tourism Administration OpenData (data.gov.tw/dataset/7777):
   - Dynamically discovers the latest V2.1 JSON/ZIP/XML resource via data.gov.tw API.
   - Matches real official photos onto the 440 curated spots.
   - Expands the dataset with 600+ additional high-quality real attractions across all
     22 Taiwan counties/cities (default target: 1,100+ total spots), accurately
     classified into sunny outdoor vs. rainy indoor modes.
3. Track 2 — Chinese Wikipedia & Wikimedia Commons API (zh.wikipedia.org):
   - Batched pageimages lookup + guarded search fallback to attach CC-licensed real
     photographs for spots lacking a verified official photo (e.g. Keelung/Yilan).

Every spot preserves a verified local `fallbackImageUrl` under public/images/ so the
frontend never renders broken images even offline or during external server hiccups.
"""

from __future__ import annotations

import argparse
import html
import io
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

try:
    import requests
except ImportError:  # pragma: no cover - stdlib fallback when requests is absent
    requests = None  # type: ignore[assignment]

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from scripts.build_spots import (
    EXPECTED_CITY_COUNT,
    EXPECTED_PER_MODE,
    OUTPUT_PATH,
    build_curated_spots,
    configure_console_encoding,
    is_external_url,
    validate_spots,
)
from scripts.spots_parts.common import CITY_SPEC_BY_ID, CITY_SPECS, IMAGE_MAP

TAIWAN_TZ = timezone(timedelta(hours=8))

DATA_GOV_METADATA_URL = "https://data.gov.tw/api/v2/rest/dataset/7777"
FALLBACK_TOURISM_URLS = (
    "https://media.taiwan.net.tw/XMLReleaseALL_public/scenic_spot_C_f.json",
    "https://media.taiwan.net.tw/XMLReleaseALL_public/ScenicSpotList.json",
)
ZH_WIKI_API_URL = "https://zh.wikipedia.org/w/api.php"
COMMONS_API_URL = "https://commons.wikimedia.org/w/api.php"

USER_AGENT = (
    "TaiwanWeatherTripBot/2.0 "
    "(https://github.com/CKaibuild/Taiwan-Weather-Trip; open-data sync)"
)

SOURCE_TOURISM = "交通部觀光署"
SOURCE_WIKIPEDIA = "維基百科"

# City lookup supporting both 臺/台 and historical county names.
CITY_NAME_TO_SPEC: dict[str, dict[str, Any]] = {}
for _spec in CITY_SPECS:
    _norm = _spec["name"].replace("臺", "台")
    CITY_NAME_TO_SPEC[_norm] = _spec
    CITY_NAME_TO_SPEC[_norm.replace("台", "臺")] = _spec

CITY_ALIASES: dict[str, str] = {
    "台北縣": "新北市",
    "臺北縣": "新北市",
    "桃園縣": "桃園市",
    "台中縣": "台中市",
    "臺中縣": "台中市",
    "台南縣": "台南市",
    "臺南縣": "台南市",
    "高雄縣": "高雄市",
    "馬祖": "連江縣",
    "連江": "連江縣",
}

DISTRICT_PATTERN = re.compile(
    r"(?:[\u4e00-\u9fff]{2,3}[縣市])?\s*([\u4e00-\u9fff]{1,4}[區鎮鄉市])"
)
HTML_TAG_PATTERN = re.compile(r"<[^>]+>")
WHITESPACE_PATTERN = re.compile(r"\s+")
PAREN_SUFFIX_PATTERN = re.compile(r"[（(][^）)]{1,24}[）)]")
NON_NAME_CHAR_PATTERN = re.compile(r"[^\w\u4e00-\u9fff]+")

# Entries matching these are usually administrative buildings, lodging, or non-spots.
EXCLUDED_NAME_KEYWORDS = (
    "停車場",
    "公廁",
    "廁所",
    "加油站",
    "派出所",
    "分局",
    "區公所",
    "鄉公所",
    "鎮公所",
    "市公所",
    "縣政府",
    "市政府",
    "農會信用部",
    "汽車旅館",
    "大飯店",
    "商務旅館",
    "民宿",
    "旅社",
    "客棧",
    "醫院",
    "衛生所",
    "郵局",
    "轉運站",
    "高鐵站",
    "火車站前",
    "測試",
)

# Strong indoor keywords — rain-friendly venues.
INDOOR_STRONG_KEYWORDS = (
    "博物館",
    "美術館",
    "紀念館",
    "文物館",
    "故事館",
    "文化館",
    "展覽館",
    "科學館",
    "工藝館",
    "生活館",
    "體驗館",
    "探索館",
    "主題館",
    "展示館",
    "陳列館",
    "藝術館",
    "海生館",
    "海科館",
    "水族館",
    "科博館",
    "科工館",
    "天文館",
    "陶博館",
    "玻璃館",
    "觀光工廠",
    "文化園區",
    "文創園區",
    "藝文特區",
    "藝文空間",
    "藝文中心",
    "藝術中心",
    "文化中心",
    "演藝廳",
    "歌劇院",
    "音樂廳",
    "圖書館",
    "戲院",
    "電影館",
    "書店",
    "茶廠",
    "茶業",
    "酒廠",
    "酒莊",
    "咖啡館",
    "咖啡廳",
    "茶屋",
    "茶坊",
    "百貨",
    "購物中心",
    "商場",
    "遊客中心",
    "溫泉會館",
    "湯屋",
    "坑道",
    "碉堡",
    "防空洞",
    "藝廊",
    "工坊",
    "手作",
    "書院",
    "教堂",
    "室內",
    "會館",
    "展演",
    "館",
)

# Strong outdoor keywords — open-air nature, coastline, trails, night markets.
OUTDOOR_STRONG_KEYWORDS = (
    "國家公園",
    "風景區",
    "步道",
    "古道",
    "登山",
    "瀑布",
    "水庫",
    "海岸",
    "海灘",
    "沙灘",
    "漁港",
    "碼頭",
    "燈塔",
    "濕地",
    "溼地",
    "公園",
    "植物園",
    "森林",
    "農場",
    "牧場",
    "老街",
    "夜市",
    "自行車道",
    "吊橋",
    "大橋",
    "天空步道",
    "觀景台",
    "瞭望台",
    "峽谷",
    "地熱",
    "草原",
    "花海",
    "親水",
    "河濱",
    "水岸",
    "露營",
    "遊樂區",
    "遊樂園",
    "動物園",
    "遊憩區",
    "海灣",
    "海濱",
    "沙洲",
    "礁",
    "島",
    "嶼",
    "溪",
    "湖",
    "潭",
    "山",
    "嶺",
    "坪",
    "谷",
    "岬",
    "灣",
)

BAD_IMAGE_SUBSTRINGS = (
    ".svg",
    ".pdf",
    ".tif",
    ".tiff",
    ".gif",
    ".webm",
    ".ogv",
    ".ogg",
    "flag_of_",
    "locator_map",
    "location_map",
    "_map.",
    "emblem_of_",
    "seal_of_",
    "coat_of_arms",
    "no_image",
    "noimage",
    "placeholder",
    "default.jpg",
    "default.png",
    "nophoto",
    "icon_",
    "logo",
)


@dataclass
class RawTourismAttraction:
    source_id: str
    name: str
    city_id: str
    city_name: str
    district: str
    description: str
    images: list[str] = field(default_factory=list)
    classes: list[str] = field(default_factory=list)
    traffic: str = ""
    open_time: str = ""
    visit_duration_minutes: int | None = None
    remarks: str = ""
    service_status: str = ""


class SimpleHttpClient:
    """HTTP helper preferring requests when installed, with urllib fallback."""

    def __init__(self, timeout: int = 25) -> None:
        self.timeout = timeout
        self._session = None
        if requests is not None:
            self._session = requests.Session()
            self._session.headers.update({"User-Agent": USER_AGENT})

    def get_bytes(self, url: str, timeout: int | None = None) -> bytes:
        effective_timeout = timeout or self.timeout
        if self._session is not None:
            resp = self._session.get(url, timeout=effective_timeout)
            resp.raise_for_status()
            return resp.content

        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=effective_timeout) as resp:
            return resp.read()

    def get_json(
        self,
        url: str,
        params: dict[str, Any] | None = None,
        timeout: int | None = None,
    ) -> Any:
        full_url = url
        if params:
            query = urllib.parse.urlencode(params)
            sep = "&" if "?" in url else "?"
            full_url = f"{url}{sep}{query}"
        raw = self.get_bytes(full_url, timeout=timeout)
        return json.loads(raw.decode("utf-8-sig"))

    def check_image_url(self, url: str, timeout: int = 6) -> bool:
        """Verify that an external image URL returns HTTP 2xx with an image MIME type."""
        if not is_good_photo_url(url):
            return False
        if self._session is not None:
            try:
                resp = self._session.head(
                    url, timeout=timeout, allow_redirects=True
                )
                ctype = (resp.headers.get("Content-Type") or "").lower()
                if 200 <= resp.status_code < 300 and (
                    ctype.startswith("image/") or (not ctype and _has_image_ext(url))
                ):
                    return True
            except Exception:
                pass
            try:
                resp = self._session.get(
                    url,
                    headers={"Range": "bytes=0-1023"},
                    timeout=timeout,
                    allow_redirects=True,
                    stream=True,
                )
                ctype = (resp.headers.get("Content-Type") or "").lower()
                resp.close()
                return 200 <= resp.status_code < 300 and ctype.startswith("image/")
            except Exception:
                return False

        # urllib fallback
        for method, extra_headers in (
            ("HEAD", {}),
            ("GET", {"Range": "bytes=0-1023"}),
        ):
            try:
                req = urllib.request.Request(
                    url,
                    method=method,
                    headers={"User-Agent": USER_AGENT, **extra_headers},
                )
                with urllib.request.urlopen(req, timeout=timeout) as resp:
                    status = getattr(resp, "status", 200)
                    ctype = (resp.headers.get("Content-Type") or "").lower()
                    if 200 <= status < 300 and ctype.startswith("image/"):
                        return True
            except Exception:
                continue
        return False


def _has_image_ext(url: str) -> bool:
    path = urllib.parse.urlparse(url).path.lower()
    return path.endswith((".jpg", ".jpeg", ".png", ".webp"))


def clean_text(value: Any) -> str:
    if value is None:
        return ""
    text = str(value)
    text = html.unescape(text)
    text = HTML_TAG_PATTERN.sub(" ", text)
    text = WHITESPACE_PATTERN.sub(" ", text).strip()
    return text


def normalize_spot_name(name: str) -> str:
    cleaned = clean_text(name).replace("臺", "台")
    cleaned = PAREN_SUFFIX_PATTERN.sub("", cleaned)
    cleaned = NON_NAME_CHAR_PATTERN.sub("", cleaned)
    return cleaned.lower()


def is_good_photo_url(url: str) -> bool:
    if not isinstance(url, str):
        return False
    trimmed = url.strip()
    if not trimmed:
        return False
    parsed = urllib.parse.urlparse(trimmed)
    if parsed.scheme not in ("https", "http") or not parsed.netloc:
        return False
    lowered = trimmed.lower()
    if any(bad in lowered for bad in BAD_IMAGE_SUBSTRINGS):
        return False
    return True


def normalize_to_city_spec(
    city_raw: str, address_raw: str = ""
) -> dict[str, Any] | None:
    """Resolve raw city/address text into one of our exact 22 CITY_SPECS."""
    for candidate in (city_raw, address_raw):
        cleaned = clean_text(candidate)
        if not cleaned:
            continue
        direct = cleaned.replace("臺", "台")
        if direct in CITY_NAME_TO_SPEC:
            return CITY_NAME_TO_SPEC[direct]
        if cleaned in CITY_ALIASES:
            return CITY_NAME_TO_SPEC[CITY_ALIASES[cleaned]]
        # Substring search (e.g., inside a full street address)
        for alias, canonical in CITY_ALIASES.items():
            if alias in cleaned:
                return CITY_NAME_TO_SPEC[canonical]
        for city_key, spec in CITY_NAME_TO_SPEC.items():
            if city_key in direct:
                return spec
    return None


def extract_district(town_raw: str, address_raw: str, city_name: str) -> str:
    town = clean_text(town_raw).replace("臺", "台")
    if town and town != city_name and len(town) <= 6:
        return town
    addr = clean_text(address_raw).replace("臺", "台")
    if addr:
        stripped = addr.replace(city_name, "", 1)
        match = DISTRICT_PATTERN.search(stripped)
        if match:
            return match.group(1)
    return "精選區域"


def discover_tourism_resource_urls(client: SimpleHttpClient) -> list[str]:
    """Query data.gov.tw dataset 7777 metadata API to discover live download URLs."""
    urls: list[str] = []
    try:
        meta = client.get_json(DATA_GOV_METADATA_URL, timeout=20)
        distributions = []
        if isinstance(meta, dict):
            if isinstance(meta.get("result"), dict):
                distributions = meta["result"].get("distribution") or []
            elif isinstance(meta.get("distribution"), list):
                distributions = meta.get("distribution") or []

        scored: list[tuple[int, str]] = []
        for dist in distributions:
            if not isinstance(dist, dict):
                continue
            dl_url = clean_text(
                dist.get("resourceDownloadURL")
                or dist.get("resourceDownloadUrl")
                or dist.get("downloadURL")
                or dist.get("url")
            )
            if not dl_url.startswith(("http://", "https://")):
                continue
            desc = clean_text(
                dist.get("resourceDescription") or dist.get("description") or ""
            ).upper()
            fmt = clean_text(
                dist.get("formatName") or dist.get("format") or ""
            ).upper()
            score = 10
            if "JSON" in desc or "JSON" in fmt or dl_url.lower().endswith(".json"):
                score += 100
            elif "XML" in desc or "XML" in fmt or dl_url.lower().endswith(".xml"):
                score += 40
            if "V2.1" in desc or "V2.0" in desc or "2.1" in desc:
                score += 30
            scored.append((score, dl_url))

        scored.sort(key=lambda item: item[0], reverse=True)
        for _, url in scored:
            if url not in urls:
                urls.append(url)
    except Exception as exc:
        print(f"提醒：無法查詢 data.gov.tw 詮釋資料 API（{exc}），改用備援下載網址。")

    for fallback_url in FALLBACK_TOURISM_URLS:
        if fallback_url not in urls:
            urls.append(fallback_url)
    return urls


def _extract_images_from_v2(raw_images: Any) -> list[str]:
    results: list[str] = []
    if isinstance(raw_images, dict):
        raw_images = raw_images.get("Image") or raw_images.get("Images") or []
    if not isinstance(raw_images, list):
        return results

    for item in raw_images:
        url = ""
        if isinstance(item, str):
            url = item.strip()
        elif isinstance(item, dict):
            url = clean_text(
                item.get("URL") or item.get("Url") or item.get("url") or ""
            )
        if is_good_photo_url(url) and url not in results:
            results.append(url)
    return results


def _extract_images_from_v1(item: dict[str, Any]) -> list[str]:
    results: list[str] = []
    for key in ("Picture1", "Picture2", "Picture3"):
        url = clean_text(item.get(key))
        if is_good_photo_url(url) and url not in results:
            results.append(url)
    return results


def _extract_classes(item: dict[str, Any]) -> list[str]:
    classes: list[str] = []
    raw_classes = item.get("AttractionClasses") or item.get("Tags") or []
    if isinstance(raw_classes, dict):
        raw_classes = (
            raw_classes.get("AttractionClass")
            or raw_classes.get("Class")
            or list(raw_classes.values())
        )
    if isinstance(raw_classes, list):
        for entry in raw_classes:
            if isinstance(entry, dict):
                val = clean_text(
                    entry.get("ClassName")
                    or entry.get("Name")
                    or entry.get("Class")
                    or ""
                )
            else:
                val = clean_text(entry)
            if val:
                classes.append(val)
    for key in ("Class1", "Class2", "Class3", "Class"):
        val = clean_text(item.get(key))
        if val:
            classes.append(val)
    return classes


def _parse_visit_duration(value: Any) -> int | None:
    if isinstance(value, (int, float)) and value > 0:
        return int(value)
    if isinstance(value, str):
        digits = re.search(r"(\d+)", value)
        if digits:
            val = int(digits.group(1))
            if 10 <= val <= 1440:
                return val
    return None


def _parse_json_records(data: Any) -> list[dict[str, Any]]:
    """Extract attraction dicts from Tourism OpenData V2.1 or V1 JSON structures."""
    if isinstance(data, list):
        return [x for x in data if isinstance(x, dict)]
    if not isinstance(data, dict):
        return []

    # V2.0 / V2.1 shapes
    for key in ("Attractions", "ScenicSpots", "Spots", "Records"):
        if isinstance(data.get(key), list):
            return [x for x in data[key] if isinstance(x, dict)]

    if isinstance(data.get("AttractionList"), dict):
        inner = data["AttractionList"].get("Attractions")
        if isinstance(inner, list):
            return [x for x in inner if isinstance(x, dict)]

    # V1 legacy shape: {"XML_Head": {"Infos": {"Info": [...]}}}
    xml_head = data.get("XML_Head")
    if isinstance(xml_head, dict):
        infos = xml_head.get("Infos")
        if isinstance(infos, dict) and isinstance(infos.get("Info"), list):
            return [x for x in infos["Info"] if isinstance(x, dict)]

    return []


def _parse_xml_attractions(xml_text: str) -> list[dict[str, Any]]:
    """Fallback XML parser supporting V2.1 <Attraction> and V1 <Info>."""
    root = ET.fromstring(xml_text)

    def strip_ns(tag: str) -> str:
        return tag.split("}", 1)[-1] if "}" in tag else tag

    records: list[dict[str, Any]] = []
    for elem in root.iter():
        tag = strip_ns(elem.tag)
        if tag not in ("Attraction", "Info"):
            continue
        item: dict[str, Any] = {}
        images: list[dict[str, str]] = []
        classes: list[str] = []
        postal: dict[str, str] = {}

        for child in elem:
            ctag = strip_ns(child.tag)
            if ctag == "PostalAddress":
                for pchild in child:
                    postal[strip_ns(pchild.tag)] = clean_text(pchild.text)
            elif ctag == "Images":
                for img_elem in child:
                    url = ""
                    for sub in img_elem:
                        if strip_ns(sub.tag).upper() == "URL":
                            url = clean_text(sub.text)
                    if url:
                        images.append({"URL": url})
            elif ctag == "AttractionClasses":
                for cls_elem in child:
                    val = clean_text(cls_elem.text)
                    if val:
                        classes.append(val)
            else:
                text_val = clean_text(child.text)
                if text_val:
                    item[ctag] = text_val

        if postal:
            item["PostalAddress"] = postal
        if images:
            item["Images"] = images
        if classes:
            item["AttractionClasses"] = classes
        records.append(item)
    return records


def parse_tourism_payload(raw_bytes: bytes) -> list[RawTourismAttraction]:
    """Decode ZIP, JSON, or XML bytes from Tourism OpenData into normalized records."""
    text_content = ""
    is_xml = False

    if raw_bytes[:4] == b"PK\x03\x04":
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            names = [n for n in zf.namelist() if not n.endswith("/")]
            json_names = [n for n in names if n.lower().endswith(".json")]
            xml_names = [n for n in names if n.lower().endswith(".xml")]
            target = (json_names or xml_names or names[:1])[0]
            is_xml = target.lower().endswith(".xml")
            text_content = zf.read(target).decode("utf-8-sig", errors="replace")
    else:
        text_content = raw_bytes.decode("utf-8-sig", errors="replace")
        is_xml = text_content.lstrip().startswith("<")

    if is_xml:
        raw_records = _parse_xml_attractions(text_content)
    else:
        raw_records = _parse_json_records(json.loads(text_content))

    parsed: list[RawTourismAttraction] = []
    for item in raw_records:
        name = clean_text(
            item.get("AttractionName")
            or item.get("ScenicSpotName")
            or item.get("Name")
            or ""
        )
        if not name or len(name) < 2:
            continue

        raw_status = item.get("ServiceStatus")
        service_status = "" if raw_status is None else clean_text(raw_status)
        if service_status in ("0", "2", "停業", "歇業", "暫停營業", "暫停開放"):
            continue

        postal = item.get("PostalAddress")
        if not isinstance(postal, dict):
            postal = {}
        located = item.get("LocatedCities")
        located_city = ""
        if isinstance(located, list) and located:
            first_loc = located[0]
            if isinstance(first_loc, dict):
                located_city = clean_text(
                    first_loc.get("Name") or first_loc.get("City") or ""
                )
            else:
                located_city = clean_text(first_loc)

        city_raw = clean_text(
            postal.get("City")
            or located_city
            or item.get("City")
            or item.get("Region")
            or ""
        )
        address_raw = clean_text(
            postal.get("StreetAddress")
            or item.get("StreetAddress")
            or item.get("Add")
            or ""
        )
        town_raw = clean_text(postal.get("Town") or item.get("Town") or "")

        city_spec = normalize_to_city_spec(city_raw, address_raw)
        if city_spec is None:
            continue

        description = clean_text(
            item.get("Description")
            or item.get("Toldescribe")
            or item.get("DescriptionDetail")
            or ""
        )
        images = _extract_images_from_v2(item.get("Images"))
        if not images:
            images = _extract_images_from_v1(item)

        source_id = clean_text(
            item.get("AttractionID")
            or item.get("ScenicSpotID")
            or item.get("Id")
            or f"{city_spec['id']}-{name}"
        )

        parsed.append(
            RawTourismAttraction(
                source_id=source_id,
                name=name,
                city_id=city_spec["id"],
                city_name=city_spec["name"],
                district=extract_district(town_raw, address_raw, city_spec["name"]),
                description=description,
                images=images,
                classes=_extract_classes(item),
                traffic=clean_text(
                    item.get("TrafficInfo") or item.get("Travellinginfo") or ""
                ),
                open_time=clean_text(
                    item.get("ServiceTimeInfo") or item.get("Opentime") or ""
                ),
                visit_duration_minutes=_parse_visit_duration(item.get("VisitDuration")),
                remarks=clean_text(item.get("Remarks") or ""),
                service_status=service_status,
            )
        )
    return parsed


def classify_spot_mode_and_meta(
    name: str, description: str, classes: list[str]
) -> tuple[str, str, str]:
    """Classify attraction as ('indoor'|'outdoor', category_label, fallback_image_key)."""
    name_text = name.replace("臺", "台")
    full_text = f"{name_text} {' '.join(classes)} {description[:180]}"

    # Night markets & trails are always outdoor even if description mentions food/buildings
    if any(kw in name_text for kw in ("夜市", "步道", "古道", "海灘", "沙灘", "漁港", "公園", "國家公園", "風景區", "瀑布", "燈塔", "濕地", "溼地", "老街", "自行車道", "農場", "牧場", "吊橋")):
        mode = "outdoor"
    elif any(kw in name_text for kw in INDOOR_STRONG_KEYWORDS):
        mode = "indoor"
    elif any(kw in name_text for kw in OUTDOOR_STRONG_KEYWORDS):
        mode = "outdoor"
    else:
        indoor_hits = sum(1 for kw in INDOOR_STRONG_KEYWORDS if kw in full_text)
        outdoor_hits = sum(1 for kw in OUTDOOR_STRONG_KEYWORDS if kw in full_text)
        mode = "indoor" if indoor_hits > outdoor_hits and indoor_hits >= 2 else "outdoor"

    if mode == "indoor":
        if any(kw in full_text for kw in ("咖啡", "茶廠", "茶屋", "茶坊", "酒廠", "酒莊", "溫泉", "湯屋")):
            return ("indoor", "茶屋休憩", "indoor_teahouse")
        if any(kw in full_text for kw in ("觀光工廠", "文創", "工坊", "手作", "書店", "體驗館", "生活館", "故事館")):
            return ("indoor", "觀光文創", "indoor_creative")
        return ("indoor", "博物館展館", "indoor_museum")

    if any(kw in full_text for kw in ("海岸", "海灘", "沙灘", "漁港", "碼頭", "燈塔", "濕地", "溼地", "湖", "潭", "海灣", "海濱", "水岸", "河濱", "礁", "島", "嶼")):
        return ("outdoor", "海岸水岸", "outdoor_waterfront")
    if any(kw in full_text for kw in ("老街", "古蹟", "廟", "寺", "宮", "祠", "眷村", "聚落", "夜市", "古城", "砲台", "炮台", "砲臺")):
        return ("outdoor", "人文街區", "outdoor_culture")
    return ("outdoor", "山林自然", "outdoor_nature")


def _truncate_sentence(text: str, max_len: int) -> str:
    cleaned = clean_text(text)
    if len(cleaned) <= max_len:
        return cleaned
    clipped = cleaned[:max_len]
    for sep in ("。", "！", "？", "；", "，"):
        pos = clipped.rfind(sep)
        if pos >= max_len // 2:
            return clipped[: pos + 1]
    return clipped.rstrip("，、 ") + "…"


def _split_summary_and_highlight(
    description: str, name: str, city_name: str, district: str, remarks: str
) -> tuple[str, str]:
    cleaned = clean_text(description)
    sentences = [s.strip() for s in re.split(r"(?<=[。！？])", cleaned) if s.strip()]
    if sentences:
        summary = _truncate_sentence(sentences[0], 95)
        if len(sentences) > 1:
            highlight = _truncate_sentence(sentences[1], 80)
        elif remarks:
            highlight = _truncate_sentence(remarks, 80)
        else:
            highlight = f"位於{city_name}{district}的代表性景點，適合安排半日或順遊探索。"
    else:
        summary = f"位於{city_name}{district}的特色景點「{name}」，適合搭配當日天氣彈性造訪。"
        highlight = f"可結合{district}周邊景點與在地小吃串連成順暢路線。"
    return summary, highlight


def _format_duration(minutes: int | None, mode: str) -> str:
    if minutes is None:
        return "1.5–2 小時"
    if minutes <= 60:
        return "1 小時"
    if minutes <= 120:
        return "1.5–2 小時"
    if minutes <= 210:
        return "2–3 小時"
    return "3 小時以上" if mode == "outdoor" else "2–3 小時"


def _is_valid_expansion_candidate(attr: RawTourismAttraction) -> bool:
    name = attr.name.strip()
    if len(name) < 2 or len(name) > 28:
        return False
    if any(bad in name for bad in EXCLUDED_NAME_KEYWORDS):
        return False
    if len(attr.description) < 20:
        return False
    return True


def _score_candidate(attr: RawTourismAttraction, verified_photo: str | None) -> int:
    score = 0
    if verified_photo:
        score += 100
        if verified_photo.startswith("https://"):
            score += 15
    if attr.traffic:
        score += 15
    if attr.open_time:
        score += 10
    if attr.district and attr.district != "精選區域":
        score += 10
    if 50 <= len(attr.description) <= 600:
        score += 15
    return score


def find_matching_tourism_attraction(
    spot_name: str, city_attractions: list[RawTourismAttraction]
) -> RawTourismAttraction | None:
    """Match an existing curated spot against Tourism OpenData within the same city."""
    target = normalize_spot_name(spot_name)
    if len(target) < 2:
        return None

    best_match: RawTourismAttraction | None = None
    best_score = 0

    for attr in city_attractions:
        if not attr.images:
            continue
        cand = normalize_spot_name(attr.name)
        if not cand:
            continue
        if cand == target:
            return attr
        if len(target) >= 3 and len(cand) >= 3:
            if target in cand or cand in target:
                shorter = min(len(target), len(cand))
                longer = max(len(target), len(cand))
                ratio = shorter / longer
                if ratio >= 0.55:
                    score = int(ratio * 100) + shorter
                    if score > best_score:
                        best_score = score
                        best_match = attr
    return best_match


def verify_photo_candidates(
    client: SimpleHttpClient, urls: set[str], max_workers: int = 16
) -> dict[str, str]:
    """Verify candidate photo URLs concurrently; returns map {raw_url: verified_url}."""
    verified: dict[str, str] = {}
    unique_urls = [u for u in urls if is_good_photo_url(u)]
    if not unique_urls:
        return verified

    def _probe(raw_url: str) -> tuple[str, str | None]:
        # Prefer HTTPS to avoid mixed-content warnings on GitHub Pages
        if raw_url.startswith("http://"):
            https_url = "https://" + raw_url[len("http://") :]
            if client.check_image_url(https_url):
                return (raw_url, https_url)
        if client.check_image_url(raw_url):
            return (raw_url, raw_url)
        return (raw_url, None)

    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = [executor.submit(_probe, url) for url in unique_urls]
        for fut in as_completed(futures):
            try:
                raw_url, ok_url = fut.result()
                if ok_url:
                    verified[raw_url] = ok_url
            except Exception:
                continue
    return verified


def _wiki_title_matches_spot(wiki_title: str, spot_name: str) -> bool:
    wt = normalize_spot_name(wiki_title)
    sn = normalize_spot_name(spot_name)
    if not wt or not sn:
        return False
    if wt == sn or sn in wt or wt in sn:
        return True
    # Character overlap ratio for slight naming differences
    sn_chars = set(sn)
    overlap = len(sn_chars & set(wt))
    return overlap >= max(3, int(len(sn_chars) * 0.65))


def fetch_wikipedia_photos(
    client: SimpleHttpClient,
    spots: list[dict[str, Any]],
    *,
    max_search_queries: int = 260,
    delay_seconds: float = 0.06,
) -> dict[str, str]:
    """Track 2: Fetch CC real photos from zh.wikipedia.org for spots lacking photos."""
    targets = [s for s in spots if not is_external_url(s.get("imageUrl", ""))]
    if not targets:
        return {}

    found: dict[str, str] = {}

    # Step 2a: Fast batched exact-title lookup (20 titles per request)
    batch_size = 20
    for start in range(0, len(targets), batch_size):
        batch = targets[start : start + batch_size]
        title_to_ids: dict[str, list[str]] = defaultdict(list)
        for spot in batch:
            clean_title = PAREN_SUFFIX_PATTERN.sub("", spot["name"]).strip()
            title_to_ids[clean_title].append(spot["id"])

        try:
            payload = client.get_json(
                ZH_WIKI_API_URL,
                params={
                    "action": "query",
                    "format": "json",
                    "formatversion": "2",
                    "prop": "pageimages",
                    "piprop": "thumbnail",
                    "pithumbsize": "960",
                    "redirects": "1",
                    "titles": "|".join(title_to_ids.keys()),
                },
                timeout=15,
            )
            query_obj = payload.get("query") or {}
            # Trace redirects back to original queried titles
            alias_map: dict[str, str] = {}
            for key in ("normalized", "redirects"):
                for entry in query_obj.get(key) or []:
                    src = entry.get("from")
                    dst = entry.get("to")
                    if src and dst:
                        alias_map[dst] = alias_map.get(src, src)

            for page in query_obj.get("pages") or []:
                thumb = (page.get("thumbnail") or {}).get("source", "")
                if not is_good_photo_url(thumb):
                    continue
                page_title = page.get("title", "")
                orig_title = alias_map.get(page_title, page_title)
                matched_ids = title_to_ids.get(orig_title) or title_to_ids.get(
                    page_title
                )
                if matched_ids:
                    for sid in matched_ids:
                        found[sid] = thumb
        except Exception as exc:
            print(f"提醒：維基百科批次查詢暫時失敗（{exc}）")

        if delay_seconds > 0:
            time.sleep(delay_seconds)

    # Step 2b: Guarded search fallback for remaining spots (curated prioritized first)
    remaining = [s for s in targets if s["id"] not in found]
    remaining.sort(key=lambda s: (0 if s.get("isCurated") else 1, s["id"]))

    for spot in remaining[:max_search_queries]:
        city_short = spot["cityName"].rstrip("市縣")
        query_term = f"{city_short} {spot['name']}"
        try:
            payload = client.get_json(
                ZH_WIKI_API_URL,
                params={
                    "action": "query",
                    "format": "json",
                    "formatversion": "2",
                    "generator": "search",
                    "gsrsearch": query_term,
                    "gsrlimit": "3",
                    "prop": "pageimages",
                    "piprop": "thumbnail",
                    "pithumbsize": "960",
                },
                timeout=12,
            )
            pages = (payload.get("query") or {}).get("pages") or []
            pages.sort(key=lambda p: p.get("index", 99))
            for page in pages:
                page_title = page.get("title", "")
                thumb = (page.get("thumbnail") or {}).get("source", "")
                if (
                    is_good_photo_url(thumb)
                    and _wiki_title_matches_spot(page_title, spot["name"])
                ):
                    found[spot["id"]] = thumb
                    break
        except Exception:
            continue

        if delay_seconds > 0:
            time.sleep(delay_seconds)

    return found


def build_spot_from_tourism(
    attr: RawTourismAttraction,
    mode: str,
    category: str,
    fallback_key: str,
    seq: int,
    photo_url: str | None,
) -> dict[str, Any]:
    spec = CITY_SPEC_BY_ID[attr.city_id]
    prefix = spec["prefix"]
    mode_code = "in" if mode == "indoor" else "out"
    fallback_path, fallback_desc = IMAGE_MAP[fallback_key]
    summary, highlight = _split_summary_and_highlight(
        attr.description, attr.name, attr.city_name, attr.district, attr.remarks
    )

    transit = (
        _truncate_sentence(attr.traffic, 95)
        if attr.traffic
        else f"位於{attr.city_name}{attr.district}，建議開啟 Google 地圖導航或搭乘在地公車前往。"
    )
    if attr.open_time and len(attr.open_time) <= 40:
        best_time = attr.open_time
    else:
        best_time = (
            "全天皆宜（出發前建議確認開放時間）"
            if mode == "indoor"
            else "上午或傍晚光線柔和時段"
        )

    weather_tip = (
        "以室內空間為主，降雨機率偏高或炎熱午後皆可自在安排。"
        if mode == "indoor"
        else "戶外動線為主，晴朗微風時段最適合造訪，建議備妥防曬與飲水。"
    )

    spot: dict[str, Any] = {
        "id": f"{prefix}-{mode_code}-od-{seq:03d}",
        "cityId": attr.city_id,
        "cityName": attr.city_name,
        "mode": mode,
        "name": attr.name,
        "district": attr.district,
        "category": category,
        "duration": _format_duration(attr.visit_duration_minutes, mode),
        "bestTime": best_time,
        "summary": summary,
        "highlight": highlight,
        "transit": transit,
        "weatherTip": weather_tip,
        "nearbyFood": f"可順遊{attr.district}周邊在地小吃與特色咖啡館",
        "imageUrl": photo_url or fallback_path,
        "fallbackImageUrl": fallback_path,
        "imageAlt": (
            f"{attr.city_name}{attr.name}實景照片"
            if photo_url
            else f"{attr.city_name}{attr.name}（{fallback_desc}）"
        ),
        "isCurated": False,
    }
    if photo_url:
        spot["imageSource"] = SOURCE_TOURISM
    return spot


def merge_and_expand_spots(
    curated_spots: list[dict[str, Any]],
    tourism_attractions: list[RawTourismAttraction],
    *,
    target_total: int = 1100,
    verified_url_map: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    """Enrich curated spots with Tourism photos and expand to target_total (1,000+)."""
    merged = [dict(spot) for spot in curated_spots]
    by_city: dict[str, list[RawTourismAttraction]] = defaultdict(list)
    for attr in tourism_attractions:
        by_city[attr.city_id].append(attr)

    def resolve_photo(attr: RawTourismAttraction) -> str | None:
        for img in attr.images:
            if verified_url_map is not None:
                if img in verified_url_map:
                    return verified_url_map[img]
            elif is_good_photo_url(img):
                return img
        return None

    # 1. Attach official Tourism photos to the 440 curated editorial spots
    existing_norm_names: dict[str, set[str]] = defaultdict(set)
    existing_exact_names: dict[str, set[str]] = defaultdict(set)
    for spot in merged:
        cid = spot["cityId"]
        existing_norm_names[cid].add(normalize_spot_name(spot["name"]))
        existing_exact_names[cid].add(spot["name"].strip())
        spot.setdefault("fallbackImageUrl", spot["imageUrl"])
        spot["isCurated"] = True

        match = find_matching_tourism_attraction(spot["name"], by_city.get(cid, []))
        if match is not None:
            photo = resolve_photo(match)
            if photo:
                spot["imageUrl"] = photo
                spot["imageAlt"] = f"{spot['cityName']}{spot['name']}實景照片"
                spot["imageSource"] = SOURCE_TOURISM

    # 2. Prepare ranked expansion candidates per (city_id, mode)
    needed_extra = max(0, target_total - len(merged))
    if needed_extra == 0 or not tourism_attractions:
        return merged

    pools: dict[tuple[str, str], list[tuple[int, RawTourismAttraction, str, str, str | None]]] = defaultdict(list)
    seen_candidate_names: dict[str, set[str]] = {
        cid: set(names) for cid, names in existing_norm_names.items()
    }

    for cid, attrs in by_city.items():
        # Prefer entries with photos first during deduplication
        ordered_attrs = sorted(
            attrs, key=lambda a: (0 if resolve_photo(a) else 1, -len(a.description))
        )
        for attr in ordered_attrs:
            if not _is_valid_expansion_candidate(attr):
                continue
            norm_name = normalize_spot_name(attr.name)
            if not norm_name or norm_name in seen_candidate_names[cid]:
                continue
            if attr.name.strip() in existing_exact_names[cid]:
                continue
            seen_candidate_names[cid].add(norm_name)

            mode, category, fallback_key = classify_spot_mode_and_meta(
                attr.name, attr.description, attr.classes
            )
            photo = resolve_photo(attr)
            score = _score_candidate(attr, photo)
            pools[(cid, mode)].append((score, attr, category, fallback_key, photo))

    for key in pools:
        pools[key].sort(key=lambda entry: (-entry[0], entry[1].name))

    # 3. Round-robin balanced allocation across all 22 cities (outdoor & indoor)
    # Ensures every city gets a fair share while still reaching target_total.
    selected_extra: list[dict[str, Any]] = []
    seq_counter: Counter[tuple[str, str]] = Counter()
    cursors: Counter[tuple[str, str]] = Counter()
    city_order = [spec["id"] for spec in CITY_SPECS]

    # Allocate in waves: outdoor then indoor per city until target_total or exhausted
    while len(selected_extra) < needed_extra:
        added_in_round = False
        for mode in ("outdoor", "indoor"):
            for cid in city_order:
                if len(selected_extra) >= needed_extra:
                    break
                pool = pools.get((cid, mode), [])
                idx = cursors[(cid, mode)]
                if idx < len(pool):
                    _, attr, category, fallback_key, photo = pool[idx]
                    cursors[(cid, mode)] += 1
                    seq_counter[(cid, mode)] += 1
                    selected_extra.append(
                        build_spot_from_tourism(
                            attr,
                            mode,
                            category,
                            fallback_key,
                            seq_counter[(cid, mode)],
                            photo,
                        )
                    )
                    added_in_round = True
        if not added_in_round:
            break

    # Keep curated spots first, followed by newly expanded spots grouped nicely by city
    city_rank = {spec["id"]: idx for idx, spec in enumerate(CITY_SPECS)}
    selected_extra.sort(
        key=lambda s: (
            city_rank.get(s["cityId"], 99),
            0 if s["mode"] == "outdoor" else 1,
            0 if is_external_url(s["imageUrl"]) else 1,
            s["id"],
        )
    )
    return [*merged, *selected_extra]


def should_skip_sync(output_path: Path, min_spots: int = 1000, min_photos: int = 500) -> bool:
    """Return True when existing public/spots.json is already enriched enough."""
    if not output_path.exists():
        return False
    try:
        data = json.loads(output_path.read_text(encoding="utf-8"))
        spots = data.get("spots") or []
        real_photos = sum(
            1 for s in spots if isinstance(s, dict) and is_external_url(str(s.get("imageUrl", "")))
        )
        return len(spots) >= min_spots and real_photos >= min_photos
    except Exception:
        return False


def write_spots_dataset(
    spots: list[dict[str, Any]], output_path: Path = OUTPUT_PATH
) -> dict[str, Any]:
    validate_spots(spots, exact_curated_only=False)
    real_photo_count = sum(1 for s in spots if is_external_url(s["imageUrl"]))
    dataset = {
        "updatedAt": datetime.now(TAIWAN_TZ).isoformat(timespec="seconds"),
        "totalCities": EXPECTED_CITY_COUNT,
        "totalSpots": len(spots),
        "spotsPerMode": EXPECTED_PER_MODE,
        "realPhotoCount": real_photo_count,
        "spots": spots,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8", newline="\n") as fp:
        json.dump(dataset, fp, ensure_ascii=False, indent=2)
        fp.write("\n")
    return dataset


def run_sync(
    *,
    target_total: int = 1100,
    verify_images: bool = True,
    enable_wikipedia: bool = True,
    wiki_delay_seconds: float = 0.06,
    output_path: Path = OUTPUT_PATH,
    client: SimpleHttpClient | None = None,
) -> dict[str, Any]:
    http = client or SimpleHttpClient()
    curated = build_curated_spots()

    # Track 1: Download Taiwan Tourism Administration OpenData
    tourism_attractions: list[RawTourismAttraction] = []
    resource_urls = discover_tourism_resource_urls(http)
    last_error: Exception | None = None
    for url in resource_urls:
        try:
            print(f"正在下載交通部觀光署開放資料：{url}")
            raw_bytes = http.get_bytes(url, timeout=45)
            tourism_attractions = parse_tourism_payload(raw_bytes)
            if tourism_attractions:
                print(f"成功解析觀光署景點資料：共 {len(tourism_attractions)} 筆有效景點")
                break
        except Exception as exc:
            last_error = exc
            print(f"下載或解析失敗（{url}）：{exc}")

    if not tourism_attractions:
        raise RuntimeError(
            f"無法從交通部觀光署取得景點開放資料（最後錯誤：{last_error}）"
        )

    # Optionally verify candidate external photo URLs before selecting spots.
    # Pre-select curated matches + top per-city/mode candidates so CI stays fast (~30-60s).
    verified_url_map: dict[str, str] | None = None
    if verify_images:
        by_city_for_check: dict[str, list[RawTourismAttraction]] = defaultdict(list)
        for attr in tourism_attractions:
            by_city_for_check[attr.city_id].append(attr)

        candidate_urls: set[str] = set()
        for spot in curated:
            match = find_matching_tourism_attraction(
                spot["name"], by_city_for_check.get(spot["cityId"], [])
            )
            if match is not None:
                for img in match.images[:2]:
                    candidate_urls.add(img)

        for cid, attrs in by_city_for_check.items():
            # Take top 70 photo-bearing valid candidates per city (balanced indoor/outdoor)
            per_mode_added: Counter[str] = Counter()
            ranked = sorted(
                (a for a in attrs if a.images and _is_valid_expansion_candidate(a)),
                key=lambda a: (
                    0 if a.images[0].startswith("https://") else 1,
                    -len(a.description),
                ),
            )
            for attr in ranked:
                mode, _, _ = classify_spot_mode_and_meta(
                    attr.name, attr.description, attr.classes
                )
                if per_mode_added[mode] >= 40:
                    continue
                candidate_urls.add(attr.images[0])
                per_mode_added[mode] += 1

        print(f"正在驗證 {len(candidate_urls)} 個候選觀光署實景圖片網址…")
        verified_url_map = verify_photo_candidates(
            http, candidate_urls, max_workers=24
        )
        print(f"觀光署實景圖片驗證通過：{len(verified_url_map)} / {len(candidate_urls)} 筆")

    merged = merge_and_expand_spots(
        curated,
        tourism_attractions,
        target_total=target_total,
        verified_url_map=verified_url_map,
    )

    # Track 2: Enrich remaining spots without real photos via Chinese Wikipedia
    if enable_wikipedia:
        print("正在透過中文維基百科 API 補齊其餘景點實景照片…")
        wiki_photos = fetch_wikipedia_photos(
            http, merged, delay_seconds=wiki_delay_seconds
        )
        wiki_attached = 0
        for spot in merged:
            if spot["id"] in wiki_photos and not is_external_url(spot["imageUrl"]):
                spot["imageUrl"] = wiki_photos[spot["id"]]
                spot["imageAlt"] = f"{spot['cityName']}{spot['name']}實景照片"
                spot["imageSource"] = SOURCE_WIKIPEDIA
                wiki_attached += 1
        print(f"維基百科成功補齊：{wiki_attached} 筆實景照片")

    dataset = write_spots_dataset(merged, output_path=output_path)
    print(
        f"完成！已寫入 {output_path}：共 {dataset['totalSpots']} 個景點（"
        f"{dataset['totalCities']} 縣市），其中 {dataset['realPhotoCount']} 個擁有實景照片。"
    )
    return dataset


def main(argv: list[str] | None = None) -> int:
    configure_console_encoding()
    parser = argparse.ArgumentParser(
        description="Sync real attraction photos (Tourism OpenData + Wikipedia) and expand to 1,000+ spots."
    )
    parser.add_argument(
        "--target-total",
        type=int,
        default=1100,
        help="Target total number of spots across all 22 cities (default: 1100).",
    )
    parser.add_argument(
        "--no-verify-images",
        action="store_true",
        help="Skip live HTTP image reachability checks (faster, less strict).",
    )
    parser.add_argument(
        "--no-wikipedia",
        action="store_true",
        help="Skip Track 2 Wikipedia photo enrichment.",
    )
    parser.add_argument(
        "--if-needed",
        action="store_true",
        help="Skip sync if public/spots.json already has 1,000+ spots and 500+ real photos.",
    )
    args = parser.parse_args(argv)

    if args.if_needed and should_skip_sync(OUTPUT_PATH):
        print("public/spots.json 已包含 1,000+ 景點與實景圖片，本次部署直接沿用現有資料。")
        return 0

    run_sync(
        target_total=max(440, args.target_total),
        verify_images=not args.no_verify_images,
        enable_wikipedia=not args.no_wikipedia,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
