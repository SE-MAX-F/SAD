// 由 tools/sync-fixture.cjs 从团队 跨校区课次与查询 样例生成。
module.exports = {
  "version": "courses-v1",
  "courses": [
    {
      "course_session_id": "CS-DEMO-01",
      "course_code": "200301",
      "course_name": "嘉定校区示例课程",
      "date": "2026-11-06",
      "start_time": "08:00",
      "end_time": "09:40",
      "campus_code": "3",
      "campus": "嘉定校区",
      "room": "A101"
    },
    {
      "course_session_id": "CS-DEMO-02",
      "course_code": "102031",
      "course_name": "四平路校区下午示例课程",
      "date": "2026-11-06",
      "start_time": "14:00",
      "end_time": "15:40",
      "campus_code": "1",
      "campus": "四平路校区",
      "room": "3102"
    }
  ],
  "campusPlaces": {
    "1": {
      "place_id": "CAMPUS-SP",
      "name": "同济大学四平路校区",
      "longitude": 121.50225,
      "latitude": 31.282587,
      "coordinate_system": "GCJ-02",
      "selection_source": "manual"
    },
    "3": {
      "place_id": "CAMPUS-JD",
      "name": "同济大学嘉定校区",
      "longitude": 121.21416,
      "latitude": 31.286012,
      "coordinate_system": "GCJ-02",
      "selection_source": "manual"
    }
  }
};
