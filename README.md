# 쵸코라떼 원정대

지하철 노선도에서 역을 누르면 출구 200m 안의 메가커피를 보여 주고, 방문 사진을 남기는 웹앱(PWA).

## 실행
`npm start` 후 표시된 주소로 접속. 빌드 과정은 없고 `www/` 폴더를 그대로 정적 호스팅(HTTPS)에 올리면 됩니다.
휴대폰: 그 주소를 열고 "홈 화면에 추가" 하면 앱처럼 설치되고, 한 번 연 화면은 지하철에서 끊겨도 열립니다.

## 카카오맵 연결
1. developers.kakao.com 에서 앱을 만들고 카카오맵 사용을 켭니다.
2. JavaScript 키에 이 앱의 주소를 웹 도메인으로 등록합니다.
3. 앱의 설정 화면에 키를 넣거나 `www/config.js` 에 적습니다.

키가 없으면 내장 지도와 `www/data/stores.json` 의 매장 목록을 씁니다.

## 스토어용 앱 (선택)
`npm install && npx cap add android` (또는 `ios`) 후 Android Studio / Xcode 에서 엽니다.
- Android: `AndroidManifest.xml` 에 `CAMERA`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` 추가
- iOS: `Info.plist` 에 `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, `NSLocationWhenInUseUsageDescription` 추가
- 카카오맵은 앱 안의 주소(`https://localhost`, iOS 는 `capacitor://localhost`)가 등록 가능한지 먼저 확인하세요.

## 데이터 갱신
`tools/build_layout.py`(노선도), `tools/build_data.py`(출구·매장·도로) 상단의 usage 참고. 갱신하면 `www/sw.js` 의 `V` 를 올립니다.

| 내용 | 출처 | 기준 | 라이선스 |
|---|---|---|---|
| 노선·역 | OpenStreetMap (npm `korea-mcp`) | 2026-10-14 | ODbL 1.0 |
| 출구 | OpenStreetMap (Daylight v1.58, AWS S3) | 2024-11 | ODbL 1.0 |
| 매장 | Overture Maps 2026-12-16 / AllThePlaces | 2026-12-02 | CDLA-Permissive 2.0 / CC0 |
| 도로 | Overture Maps 2026-12-16 (OpenStreetMap) | 2026-12 | ODbL 1.0 |
