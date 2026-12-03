// 由 tools/sync-fixture.cjs 从团队 normal 样例生成。
module.exports = {
  "request": {
    "query_id": "Q-normal",
    "request_revision": 1,
    "conditions": {
      "origin": {
        "place_id": "O",
        "name": "测试起点O",
        "longitude": 121,
        "latitude": 31,
        "coordinate_system": "GCJ-02",
        "selection_source": "manual"
      },
      "destination": {
        "place_id": "D",
        "name": "测试终点D",
        "longitude": 121.01,
        "latitude": 31.01,
        "coordinate_system": "GCJ-02",
        "selection_source": "manual"
      },
      "departure_at": "2026-11-02T17:50:00+08:00",
      "timezone": "Asia/Shanghai",
      "identity_category": "student",
      "luggage": "携带行李",
      "preferences": [
        "duration_s"
      ]
    }
  },
  "response": {
    "query_id": "Q-normal",
    "request_revision": 1,
    "result_id": "R-normal",
    "overall_state": "results",
    "conditions": {
      "origin": {
        "place_id": "O",
        "name": "测试起点O",
        "longitude": 121,
        "latitude": 31,
        "coordinate_system": "GCJ-02",
        "selection_source": "manual"
      },
      "destination": {
        "place_id": "D",
        "name": "测试终点D",
        "longitude": 121.01,
        "latitude": 31.01,
        "coordinate_system": "GCJ-02",
        "selection_source": "manual"
      },
      "departure_at": "2026-11-02T17:50:00+08:00",
      "timezone": "Asia/Shanghai",
      "identity_category": "student",
      "luggage": "携带行李",
      "preferences": [
        "duration_s"
      ]
    },
    "coverage_complete": true,
    "field_issues": [],
    "version_refs": [
      {
        "plan_id": "P-DEMO-A",
        "version_id": "V-DEMO-A1"
      }
    ],
    "candidate_outcomes": [
      {
        "plan_id": "P-DEMO-A",
        "version_id": "V-DEMO-A1",
        "state": "applicable",
        "reasons": [
          "适用"
        ],
        "itinerary": {
          "query_id": "Q-normal",
          "plan_id": "P-DEMO-A",
          "version_id": "V-DEMO-A1",
          "steps": [
            {
              "sequence": 1,
              "type": "walk",
              "start_at": "2026-11-02T17:50:00+08:00",
              "end_at": "2026-11-02T18:02:00+08:00",
              "duration_s": 720,
              "distance_m": 800,
              "from": "O",
              "to": "S1",
              "leg_id": null,
              "trip_id": null,
              "service_date": null,
              "walk_estimate_id": "WE-1"
            },
            {
              "sequence": 2,
              "type": "wait",
              "start_at": "2026-11-02T18:02:00+08:00",
              "end_at": "2026-11-02T18:10:00+08:00",
              "duration_s": 480,
              "from": "S1",
              "to": "S1",
              "leg_id": null,
              "trip_id": null,
              "service_date": null,
              "walk_estimate_id": null
            },
            {
              "sequence": 3,
              "type": "ride",
              "start_at": "2026-11-02T18:10:00+08:00",
              "end_at": "2026-11-02T18:40:00+08:00",
              "duration_s": 1800,
              "leg_id": "L1",
              "trip_id": "A1810",
              "service_date": "2026-11-02",
              "from": "S1",
              "to": "S2",
              "walk_estimate_id": null
            },
            {
              "sequence": 4,
              "type": "walk",
              "start_at": "2026-11-02T18:40:00+08:00",
              "end_at": "2026-11-02T18:48:00+08:00",
              "duration_s": 480,
              "distance_m": 500,
              "from": "S2",
              "to": "S3",
              "leg_id": "W-MIDDLE",
              "trip_id": null,
              "service_date": null,
              "walk_estimate_id": "WE-4"
            },
            {
              "sequence": 5,
              "type": "wait",
              "start_at": "2026-11-02T18:48:00+08:00",
              "end_at": "2026-11-02T18:55:00+08:00",
              "duration_s": 420,
              "from": "S3",
              "to": "S3",
              "leg_id": null,
              "trip_id": null,
              "service_date": null,
              "walk_estimate_id": null
            },
            {
              "sequence": 6,
              "type": "ride",
              "start_at": "2026-11-02T18:55:00+08:00",
              "end_at": "2026-11-02T19:20:00+08:00",
              "duration_s": 1500,
              "leg_id": "L2",
              "trip_id": "B1855",
              "service_date": "2026-11-02",
              "from": "S3",
              "to": "S4",
              "walk_estimate_id": null
            },
            {
              "sequence": 7,
              "type": "walk",
              "start_at": "2026-11-02T19:20:00+08:00",
              "end_at": "2026-11-02T19:25:00+08:00",
              "duration_s": 300,
              "distance_m": 350,
              "from": "S4",
              "to": "D",
              "leg_id": null,
              "trip_id": null,
              "service_date": null,
              "walk_estimate_id": "WE-7"
            }
          ],
          "selected_trips": [
            "A1810",
            "B1855"
          ],
          "arrive_at": "2026-11-02T19:25:00+08:00",
          "duration_s": 5700,
          "walk_distance_m": 1650,
          "transfer_count": 1,
          "fare_components": [
            {
              "fare_id": "F1",
              "covered_leg_ids": [
                "L1"
              ],
              "state": "known",
              "amount_fen": 600
            },
            {
              "fare_id": "F2",
              "covered_leg_ids": [
                "L2"
              ],
              "state": "known",
              "amount_fen": 400
            }
          ],
          "known_fare_subtotal_fen": 1000,
          "total_fare_fen": 1000,
          "fare_complete": true,
          "reservation_missing_fields": [
            "reservation_channel"
          ],
          "itinerary_id": "I-DEMO-A1",
          "source_refs": [
            "E-DEMO-01"
          ],
          "feedback_context": {
            "plan_id": "P-DEMO-A",
            "viewed_version_id": "V-DEMO-A1"
          }
        },
        "candidate_id": "C-DEMO-A"
      }
    ],
    "ranking": {
      "preferences_used": [
        "duration_s"
      ],
      "ranked": [
        "I-DEMO-A1"
      ],
      "unranked": []
    },
    "sources": [
      {
        "evidence_id": "E-DEMO-01",
        "kind": "synthetic",
        "title": "合成班次与费用",
        "reference": "Assignment-3/Implementation/query-design/fixtures.json",
        "publisher": "测试资料编制者",
        "published_at": "2026-10-31T09:00:00+08:00",
        "checked_at": "2026-10-31T10:00:00+08:00",
        "valid_from": "2026-11-01",
        "valid_to": "2026-11-30"
      }
    ],
    "explanation": {
      "state": "not_requested",
      "result_id": "R-normal",
      "text": null
    },
    "recovery": {
      "action": "none",
      "stage": null
    }
  }
};
