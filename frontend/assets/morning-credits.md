# 清晨树影

木廊、花木、池水、风铃及其动画均由 `frontend/js/world-morning.js` 实时构建。远处庭院的光照与倒影取样、木材表面细节使用以下本地转码的 [Poly Haven CC0 素材](https://polyhaven.com/license)。

- `morning-garden.webp` 使用 [Chinese Garden](https://polyhaven.com/a/chinese_garden)，作者 Andreas Mischok。从 8192 × 4096 的原始色调映射全景中截取 180° × 90° 的庭院扇区，并以原像素密度保存为 4096 × 2048 WebP。庭院以外的方向仅用于次级反光。
- `morning-wood.webp`、`morning-grain.webp` 和 `morning-roughness.webp` 使用 [Lacquered Cherry Wood](https://polyhaven.com/a/lacquered_cherry_wood)，由 Jenelle van Heerden 扫描，Rico Cilliers 处理。木纹和 OpenGL 法线保留 2048 × 2048，粗糙度采样使用 1024 × 1024。
