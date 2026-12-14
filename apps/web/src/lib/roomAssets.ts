import type { RoomTypeImage, RoomTypeSummary } from '@hotel/contract';

interface AssetSet {
  primary: string;
  secondary: string;
  primaryAlt: string;
  secondaryAlt: string;
}

/**
 * 本地图片资产与房型 code 的对应关系。
 * 种子数据把云屿/庭院的图片写成了 cloud-1 / courtyard-1（资产实际为 suite-1 / family-1），
 * 这里做展示兜底；后端修正后仍然优先使用接口返回的图片。
 */
const ROOM_ASSETS: Record<string, AssetSet> = {
  woodland_king: {
    primary: '/images/rooms/woodland-1.jpg',
    secondary: '/images/rooms/woodland-2.jpg',
    primaryAlt: '栖木大床房内景，暖光下的原木床与庭院窗景',
    secondaryAlt: '栖木大床房另一侧，落地窗边的座椅与树影',
  },
  harbor_twin: {
    primary: '/images/rooms/harbor-1.jpg',
    secondary: '/images/rooms/harbor-2.jpg',
    primaryAlt: '听涛双床房，两张单人床与明亮木色墙面',
    secondaryAlt: '听涛双床房的窗边与阅读灯',
  },
  cloud_suite: {
    primary: '/images/rooms/suite-1.jpg',
    secondary: '/images/rooms/suite-2.jpg',
    primaryAlt: '云屿套房，面向城市天际线的起居区与卧室',
    secondaryAlt: '云屿套房的沙发区与城市窗景',
  },
  courtyard_family: {
    primary: '/images/rooms/family-1.jpg',
    secondary: '/images/rooms/family-2.jpg',
    primaryAlt: '庭院家庭房，浅色木地板与通向后院的门',
    secondaryAlt: '庭院家庭房的家庭活动区与双层床',
  },
};

const PUBLIC_IMAGE: RoomTypeImage = {
  src: '/images/lobby.jpg',
  alt: '屿居公共区域：暮色中的入口、泳池与水面',
};

function assetsFor(code: string): AssetSet | undefined {
  return ROOM_ASSETS[code];
}

function isKnownBrokenPath(code: string, src: string): boolean {
  if (code === 'cloud_suite') return /\/cloud-\d+\.jpg$/.test(src);
  if (code === 'courtyard_family') return /\/courtyard-\d+\.jpg$/.test(src);
  return false;
}

function normalizeAlt(room: RoomTypeSummary, image: RoomTypeImage, index: number): string {
  const assets = assetsFor(room.code);
  const apiAlt = image.alt?.trim() ?? '';
  if (apiAlt && apiAlt !== room.name && apiAlt.length > room.name.length) return apiAlt;
  if (index === 0 && assets) return assets.primaryAlt;
  if (index > 0 && assets) return assets.secondaryAlt;
  return `${room.name}客房内景`;
}

/** 房型主图：优先接口图，识别到已知错误路径时退回本地资产。 */
export function resolveRoomImage(room: RoomTypeSummary): RoomTypeImage {
  const first = room.images[0];
  const assets = assetsFor(room.code);
  if (!first) {
    return assets
      ? { src: assets.primary, alt: assets.primaryAlt }
      : { src: '', alt: `${room.name}客房内景` };
  }
  if (isKnownBrokenPath(room.code, first.src) && assets) {
    return { src: assets.primary, alt: assets.primaryAlt };
  }
  return { src: first.src, alt: normalizeAlt(room, first, 0) };
}

/** 主图加载失败时的本地兜底。 */
export function fallbackRoomImage(room: RoomTypeSummary): RoomTypeImage | undefined {
  const assets = assetsFor(room.code);
  return assets ? { src: assets.primary, alt: assets.primaryAlt } : undefined;
}

/** 详情页图集：至少 3 张；接口缺图时补本地的第二张与公共区域。 */
export function buildRoomGallery(room: RoomTypeSummary): RoomTypeImage[] {
  const assets = assetsFor(room.code);
  const images: RoomTypeImage[] = [];

  for (const image of room.images) {
    if (!image.src || isKnownBrokenPath(room.code, image.src)) continue;
    if (images.some((existing) => existing.src === image.src)) continue;
    images.push({ ...image, alt: normalizeAlt(room, image, images.length) });
  }

  if (images.length === 0 && assets) {
    images.push({ src: assets.primary, alt: assets.primaryAlt });
  }
  if (assets && !images.some((image) => image.src === assets.secondary) && images.length < 3) {
    images.push({ src: assets.secondary, alt: assets.secondaryAlt });
  }
  if (images.length < 3 && !images.some((image) => image.src === PUBLIC_IMAGE.src)) {
    images.push(PUBLIC_IMAGE);
  }

  return images.slice(0, 3);
}
