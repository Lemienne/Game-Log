// 여러 모델과 화면에서 함께 쓰는 값 목록 (architecture.md §5)

// 게임 상태
const STATUSES = ["none", "wishlist", "backlog", "playing", "completed", "dropped"];

const STATUS_LABELS = {
  none: "미지정",
  wishlist: "위시리스트",
  backlog: "예정",
  playing: "플레이 중",
  completed: "완료",
  dropped: "중단",
};

// 보유 플랫폼
const PLATFORMS = ["steam", "pc", "switch", "switch2", "ps5", "ps4", "xbox", "mobile", "other"];

const PLATFORM_LABELS = {
  steam: "PC · Steam",
  pc: "PC",
  switch: "Nintendo Switch",
  switch2: "Nintendo Switch 2",
  ps5: "PlayStation 5",
  ps4: "PlayStation 4",
  xbox: "Xbox",
  mobile: "모바일",
  other: "기타",
};

// 보유 정보 출처 (steam이면 동기화가 관리)
const OWNERSHIP_SOURCES = ["steam", "manual"];

// Steam 동기화 결과
const SYNC_STATUSES = ["ok", "private_or_empty", "error"];

// 게임 메타데이터 출처
const METADATA_SOURCES = ["igdb", "steam"];

// 비밀번호 최소 길이 (스키마에는 해시만 있어 컨트롤러에서 검사)
const PASSWORD_MIN_LENGTH = 8;

// IGDB 게임 현지화 지역: 한국(ko-KR)
const IGDB_KOREA_REGION = 2;

// 로그인·가입 화면에 커버를 띄울 후보 게임의 IGDB id
const LOGIN_POSTER_IGDB_IDS = [
  1942, // The Witcher 3: Wild Hunt
  113112, // Hades
  119133, // Elden Ring
  17000, // Stardew Valley
  14593, // Hollow Knight
  26226, // Celeste
  72, // Portal 2
  119171, // Baldur's Gate 3
  1877, // Cyberpunk 2077
  25076, // Red Dead Redemption 2
  7346, // The Legend of Zelda: Breath of the Wild
  26472, // Disco Elysium
];

// 로그인·가입 화면에 한 번에 보여 줄 커버 수
const LOGIN_POSTER_COUNT = 3;

module.exports = {
  STATUSES,
  STATUS_LABELS,
  PLATFORMS,
  PLATFORM_LABELS,
  OWNERSHIP_SOURCES,
  SYNC_STATUSES,
  METADATA_SOURCES,
  PASSWORD_MIN_LENGTH,
  IGDB_KOREA_REGION,
  LOGIN_POSTER_IGDB_IDS,
  LOGIN_POSTER_COUNT,
};
