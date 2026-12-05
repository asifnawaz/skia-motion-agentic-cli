import { Asset } from 'expo-asset';
import { preloadMotionAssets, useMotionAsset, type MotionAssetOptions } from './useMotionAsset';

function source(moduleId: number) {
  return { uri: Asset.fromModule(moduleId).uri };
}

export function useExpoMotionAsset(moduleId: number | null | undefined, options?: MotionAssetOptions) {
  return useMotionAsset(moduleId == null ? null : source(moduleId), options);
}

export function preloadExpoMotionAssets(moduleIds: readonly number[], options?: MotionAssetOptions) {
  return preloadMotionAssets(moduleIds.map(source), options);
}
