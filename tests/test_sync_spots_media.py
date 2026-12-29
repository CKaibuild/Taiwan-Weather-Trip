"""Offline unit tests for scripts/sync_spots_media.py and build_spots.py."""

from __future__ import annotations

import io
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import MagicMock

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from scripts.build_spots import build_curated_spots, validate_spots
from scripts.spots_parts.common import CITY_SPECS
from scripts.sync_spots_media import (
    SOURCE_TOURISM,
    SOURCE_WIKIPEDIA,
    classify_spot_mode_and_meta,
    discover_tourism_resource_urls,
    fetch_wikipedia_photos,
    is_good_photo_url,
    merge_and_expand_spots,
    normalize_to_city_spec,
    parse_tourism_payload,
    run_sync,
    should_skip_sync,
    verify_photo_candidates,
)


def _make_zip_bytes(filename: str, text: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(filename, text.encode("utf-8-sig"))
    return buf.getvalue()


class SyncSpotsMediaTests(unittest.TestCase):
    def test_discover_tourism_resource_urls_ranks_v21_json_first(self) -> None:
        mock_client = MagicMock()
        mock_client.get_json.return_value = {
            "result": {
                "distribution": [
                    {
                        "resourceDescription": "觀光資料標準V2.1—景點XML",
                        "formatName": "ZIP",
                        "resourceDownloadURL": "https://media.taiwan.net.tw/od/attractions_xml.zip",
                    },
                    {
                        "resourceDescription": "觀光資料標準V2.1—景點JSON",
                        "formatName": "ZIP",
                        "resourceDownloadURL": "https://media.taiwan.net.tw/od/attractions_json.zip",
                    },
                ]
            }
        }
        urls = discover_tourism_resource_urls(mock_client)
        self.assertEqual(urls[0], "https://media.taiwan.net.tw/od/attractions_json.zip")
        self.assertEqual(urls[1], "https://media.taiwan.net.tw/od/attractions_xml.zip")
        self.assertGreaterEqual(len(urls), 3)

    def test_parse_tourism_v21_zip_and_skip_closed(self) -> None:
        payload = {
            "Attractions": [
                {
                    "AttractionID": "A001",
                    "AttractionName": "象山親山步道",
                    "Description": "眺望台北101與盆地夜景的人氣郊山步道。沿途設有多座觀景平台。",
                    "PostalAddress": {
                        "City": "臺北市",
                        "Town": "信義區",
                        "StreetAddress": "臺北市信義區信義路五段150巷",
                    },
                    "Images": [
                        {"URL": "https://media.taiwan.net.tw/img/xiangshan.jpg", "Name": "象山"}
                    ],
                    "TrafficInfo": "搭乘捷運淡水信義線至象山站2號出口步行約10分鐘。",
                    "ServiceTimeInfo": "全日開放",
                    "ServiceStatus": 1,
                },
                {
                    "AttractionID": "A002",
                    "AttractionName": "已歇業測試景點",
                    "Description": "此處已永久停業不應納入資料集。",
                    "PostalAddress": {"City": "臺北市", "Town": "中正區"},
                    "ServiceStatus": 0,
                },
            ]
        }
        raw_zip = _make_zip_bytes("AttractionList.json", json.dumps(payload, ensure_ascii=False))
        parsed = parse_tourism_payload(raw_zip)
        self.assertEqual(len(parsed), 1)
        self.assertEqual(parsed[0].city_id, "taipei")
        self.assertEqual(parsed[0].city_name, "台北市")
        self.assertEqual(parsed[0].district, "信義區")
        self.assertEqual(
            parsed[0].images, ["https://media.taiwan.net.tw/img/xiangshan.jpg"]
        )

    def test_parse_tourism_v1_json_and_xml_fallback(self) -> None:
        v1_payload = {
            "XML_Head": {
                "Infos": {
                    "Info": [
                        {
                            "Id": "C1_1",
                            "Name": "蘭陽博物館",
                            "Toldescribe": "以北關海岸單面山為靈感的建築，展示宜蘭山海平原文化。",
                            "Region": "宜蘭縣",
                            "Town": "頭城鎮",
                            "Add": "宜蘭縣頭城鎮青雲路三段750號",
                            "Picture1": "https://media.taiwan.net.tw/img/lym.jpg",
                        }
                    ]
                }
            }
        }
        v1_parsed = parse_tourism_payload(
            json.dumps(v1_payload, ensure_ascii=False).encode("utf-8")
        )
        self.assertEqual(len(v1_parsed), 1)
        self.assertEqual(v1_parsed[0].city_id, "yilan")
        self.assertEqual(v1_parsed[0].images, ["https://media.taiwan.net.tw/img/lym.jpg"])

        xml_str = """<?xml version="1.0" encoding="utf-8"?>
        <AttractionList xmlns="https://media.taiwan.net.tw/standard/schema/2.0">
          <Attractions>
            <Attraction>
              <AttractionID>X01</AttractionID>
              <AttractionName>奇美博物館</AttractionName>
              <Description>西洋藝術與樂器典藏豐富的白色宮殿博物館。</Description>
              <PostalAddress>
                <City>臺南市</City>
                <Town>仁德區</Town>
              </PostalAddress>
              <Images>
                <Image><URL>https://media.taiwan.net.tw/img/chimei.jpg</URL></Image>
              </Images>
            </Attraction>
          </Attractions>
        </AttractionList>"""
        xml_parsed = parse_tourism_payload(xml_str.encode("utf-8"))
        self.assertEqual(len(xml_parsed), 1)
        self.assertEqual(xml_parsed[0].city_id, "tainan")
        self.assertEqual(xml_parsed[0].city_name, "台南市")
        self.assertEqual(
            xml_parsed[0].images, ["https://media.taiwan.net.tw/img/chimei.jpg"]
        )

    def test_classify_indoor_and_outdoor_modes(self) -> None:
        self.assertEqual(
            classify_spot_mode_and_meta("國立台灣美術館", "當代藝術特展", [])[0],
            "indoor",
        )
        self.assertEqual(
            classify_spot_mode_and_meta("金車噶瑪蘭威士忌酒廠", "室內導覽與品飲", [])[0],
            "indoor",
        )
        self.assertEqual(
            classify_spot_mode_and_meta("士林夜市", "台北著名小吃與市集", [])[0],
            "outdoor",
        )
        self.assertEqual(
            classify_spot_mode_and_meta("太魯閣砂卡礑步道", "峽谷溪水景觀步道", [])[0],
            "outdoor",
        )

    def test_normalize_city_aliases_and_bad_photo_filtering(self) -> None:
        self.assertEqual(normalize_to_city_spec("臺中市")["id"], "taichung")
        self.assertEqual(normalize_to_city_spec("馬祖")["id"], "lienchiang")
        self.assertEqual(
            normalize_to_city_spec("", "屏東縣恆春鎮鵝鑾路301號")["id"], "pingtung"
        )
        self.assertFalse(is_good_photo_url("https://upload.wikimedia.org/Map_of_Taiwan.svg"))
        self.assertFalse(is_good_photo_url("https://example.com/no_image.jpg"))
        self.assertTrue(
            is_good_photo_url("https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Taipei_101.jpg/960px-Taipei_101.jpg")
        )

    def test_verify_photo_candidates_upgrades_http_and_drops_broken(self) -> None:
        mock_client = MagicMock()

        def fake_check(url: str, timeout: int = 6) -> bool:
            return url in (
                "https://secure.gov.tw/ok.jpg",
                "https://upgrade.gov.tw/pic.jpg",
            )

        mock_client.check_image_url.side_effect = fake_check
        verified = verify_photo_candidates(
            mock_client,
            {
                "https://secure.gov.tw/ok.jpg",
                "http://upgrade.gov.tw/pic.jpg",
                "https://broken.gov.tw/404.jpg",
            },
            max_workers=4,
        )
        self.assertEqual(verified["https://secure.gov.tw/ok.jpg"], "https://secure.gov.tw/ok.jpg")
        self.assertEqual(verified["http://upgrade.gov.tw/pic.jpg"], "https://upgrade.gov.tw/pic.jpg")
        self.assertNotIn("https://broken.gov.tw/404.jpg", verified)

    def test_wikipedia_enrichment_handles_redirects_and_filters_mismatches(self) -> None:
        mock_client = MagicMock()
        mock_client.get_json.side_effect = [
            # Step 2a batch exact title response
            {
                "query": {
                    "redirects": [{"from": "象山親山步道", "to": "象山 (臺北市)"}],
                    "pages": [
                        {
                            "title": "象山 (臺北市)",
                            "thumbnail": {
                                "source": "https://upload.wikimedia.org/wikipedia/commons/thumb/xiangshan.jpg/960px-xiangshan.jpg"
                            },
                        },
                        {
                            "title": "和平島地質公園",
                            "missing": True,
                        },
                    ],
                }
            },
            # Step 2b search response for 和平島地質公園
            {
                "query": {
                    "pages": [
                        {
                            "index": 1,
                            "title": "和平島公園",
                            "thumbnail": {
                                "source": "https://upload.wikimedia.org/wikipedia/commons/thumb/heping.jpg/960px-heping.jpg"
                            },
                        }
                    ]
                }
            },
        ]

        sample_spots = [
            {
                "id": "tp-out-01",
                "cityName": "台北市",
                "name": "象山親山步道",
                "imageUrl": "images/taiwan_outdoor_nature_1797867694528.jpg",
                "isCurated": True,
            },
            {
                "id": "kl-out-01",
                "cityName": "基隆市",
                "name": "和平島地質公園",
                "imageUrl": "images/taiwan_outdoor_waterfront_1797867695035.jpg",
                "isCurated": True,
            },
        ]
        found = fetch_wikipedia_photos(
            mock_client, sample_spots, max_search_queries=5, delay_seconds=0
        )
        self.assertEqual(
            found["tp-out-01"],
            "https://upload.wikimedia.org/wikipedia/commons/thumb/xiangshan.jpg/960px-xiangshan.jpg",
        )
        self.assertEqual(
            found["kl-out-01"],
            "https://upload.wikimedia.org/wikipedia/commons/thumb/heping.jpg/960px-heping.jpg",
        )

    def test_full_expansion_reaches_1100_spots_and_passes_validation(self) -> None:
        curated = build_curated_spots()
        self.assertEqual(len(curated), 440)

        # Build synthetic Tourism OpenData records across all 22 cities (20 outdoor + 20 indoor each)
        attractions_json = []
        # Include exact match for one curated spot to verify photo attachment
        attractions_json.append(
            {
                "AttractionID": "MATCH-01",
                "AttractionName": curated[0]["name"],
                "Description": "官方實景測試描述，供驗證既有精選景點配對實景圖片功能。",
                "PostalAddress": {
                    "City": curated[0]["cityName"].replace("台", "臺"),
                    "Town": curated[0]["district"],
                },
                "Images": [
                    {"URL": "https://media.taiwan.net.tw/img/curated_match_01.jpg"}
                ],
                "ServiceStatus": 1,
            }
        )

        for spec in CITY_SPECS:
            city_official = spec["name"].replace("台", "臺")
            for idx in range(1, 21):
                attractions_json.append(
                    {
                        "AttractionID": f"{spec['prefix']}-out-{idx}",
                        "AttractionName": f"{spec['name']}濱海觀景步道{idx}號",
                        "Description": f"位於{city_official}的開闊海岸觀景步道，視野遼闊適合晴朗天氣漫步散心與拍照。",
                        "PostalAddress": {
                            "City": city_official,
                            "Town": "海濱區",
                            "StreetAddress": f"{city_official}海濱區景觀路{idx}號",
                        },
                        "Images": [
                            {
                                "URL": f"https://media.taiwan.net.tw/img/{spec['prefix']}_out_{idx}.jpg"
                            }
                        ],
                        "TrafficInfo": "搭乘在地台灣好行或公車於景觀站下車步行即達。",
                        "ServiceStatus": 1,
                    }
                )
                attractions_json.append(
                    {
                        "AttractionID": f"{spec['prefix']}-in-{idx}",
                        "AttractionName": f"{spec['name']}地方工藝博物館{idx}館",
                        "Description": f"展示{city_official}在地工藝與歷史典藏的現代室內展館，雨天也能從容參觀。",
                        "PostalAddress": {
                            "City": city_official,
                            "Town": "文化區",
                            "StreetAddress": f"{city_official}文化區博愛路{idx}號",
                        },
                        "Images": [
                            {
                                "URL": f"https://media.taiwan.net.tw/img/{spec['prefix']}_in_{idx}.jpg"
                            }
                        ],
                        "TrafficInfo": "市區公車文化中心站下車步行約5分鐘。",
                        "ServiceStatus": 1,
                    }
                )

        tourism_records = parse_tourism_payload(
            json.dumps({"Attractions": attractions_json}, ensure_ascii=False).encode("utf-8")
        )
        merged = merge_and_expand_spots(curated, tourism_records, target_total=1100)

        self.assertEqual(len(merged), 1100)
        validate_spots(merged, exact_curated_only=False, min_total=1000)
        # First curated spot should have received its matched Tourism photo
        self.assertEqual(
            merged[0]["imageUrl"],
            "https://media.taiwan.net.tw/img/curated_match_01.jpg",
        )
        self.assertEqual(merged[0]["imageSource"], SOURCE_TOURISM)
        self.assertTrue(merged[0]["fallbackImageUrl"].startswith("images/"))

        # Verify balanced expansion across all 22 cities
        city_counts = {spec["id"]: 0 for spec in CITY_SPECS}
        for spot in merged:
            city_counts[spot["cityId"]] += 1
        self.assertTrue(all(cnt >= 45 for cnt in city_counts.values()))

    def test_run_sync_end_to_end_and_should_skip_sync(self) -> None:
        # Build minimal mocked client returning valid OpenData ZIP + Wikipedia response
        attractions_json = []
        for spec in CITY_SPECS:
            city_official = spec["name"].replace("台", "臺")
            for idx in range(1, 18):
                attractions_json.append(
                    {
                        "AttractionID": f"E2E-{spec['prefix']}-{idx}",
                        "AttractionName": f"{spec['name']}自然生態公園{idx}",
                        "Description": f"介紹{city_official}的自然生態公園，擁有完善步道與綠意景觀適合晴天出遊。",
                        "PostalAddress": {"City": city_official, "Town": "中心區"},
                        "Images": [
                            {
                                "URL": f"https://media.taiwan.net.tw/img/e2e_{spec['prefix']}_{idx}.jpg"
                            }
                        ],
                    }
                )
                attractions_json.append(
                    {
                        "AttractionID": f"E2E-IN-{spec['prefix']}-{idx}",
                        "AttractionName": f"{spec['name']}人文故事館{idx}",
                        "Description": f"展示{city_official}地方記憶的室內人文故事館，設有互動展區與咖啡休憩區。",
                        "PostalAddress": {"City": city_official, "Town": "中心區"},
                        "Images": [
                            {
                                "URL": f"https://media.taiwan.net.tw/img/e2e_in_{spec['prefix']}_{idx}.jpg"
                            }
                        ],
                    }
                )

        zip_bytes = _make_zip_bytes(
            "Attractions.json",
            json.dumps({"Attractions": attractions_json}, ensure_ascii=False),
        )

        mock_client = MagicMock()
        mock_client.get_bytes.return_value = zip_bytes

        def fake_get_json(url: str, params: dict | None = None, timeout: int | None = None):
            if "data.gov.tw" in url:
                return {
                    "result": {
                        "distribution": [
                            {
                                "resourceDescription": "觀光資料標準V2.1—景點JSON",
                                "resourceDownloadURL": "https://media.taiwan.net.tw/od/attractions.zip",
                            }
                        ]
                    }
                }
            # Wikipedia batch lookup
            return {
                "query": {
                    "pages": [
                        {
                            "title": "和平島地質公園",
                            "thumbnail": {
                                "source": "https://upload.wikimedia.org/wikipedia/commons/thumb/heping.jpg/960px-heping.jpg"
                            },
                        }
                    ]
                }
            }

        mock_client.get_json.side_effect = fake_get_json
        mock_client.check_image_url.return_value = True

        with tempfile.TemporaryDirectory() as tmpdir:
            out_path = Path(tmpdir) / "spots.json"
            self.assertFalse(should_skip_sync(out_path))

            dataset = run_sync(
                target_total=1050,
                verify_images=True,
                enable_wikipedia=True,
                wiki_delay_seconds=0.0,
                output_path=out_path,
                client=mock_client,
            )
            self.assertEqual(dataset["totalSpots"], 1050)
            self.assertGreaterEqual(dataset["realPhotoCount"], 600)
            self.assertTrue(should_skip_sync(out_path))
            # Verify Wikipedia source was attached to at least one curated spot
            wiki_spots = [
                s for s in dataset["spots"] if s.get("imageSource") == SOURCE_WIKIPEDIA
            ]
            self.assertGreaterEqual(len(wiki_spots), 1)


if __name__ == "__main__":
    unittest.main()
