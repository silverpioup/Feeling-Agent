# 三维场景素材

项目内的 Blender 脚本生成桌上阅读灯、茶具、翻开的书、眼镜、文具与窗边的橘猫。见 [build_study.py](../../scripts/build_study.py) 和 [build_sleeper.py](../../scripts/build_sleeper.py)。服装五金、吊饰、台灯拉坠、晴天娃娃、双层玻璃风铃、网绳浮球和锦鲤使用本地 Blender 脚本建模，源文件见 [build_fittings.py](../../scripts/build_fittings.py)、[build_room_pieces.py](../../scripts/build_room_pieces.py) 和 [build_koi.py](../../scripts/build_koi.py)。窗框、书柜、桌子、木廊、海岸和雨窗等由 Three.js 构建。四张菜单缩略图来自本项目场景的实际渲染。

本项目使用 ImageGen 生成了旧书装帧、地毯、绿萝叶片的表面纹理及雨夜的远港素材。对应文件为 `study-foil.webp`、`study-rug.webp`、`rain-ivy.webp` 和 `rain-harbour.webp`。第二轮生成的装帧、山茶花、海湾、远港与山林等纹理和远景见[造型记录](art-direction.md)，含文件链接、制作说明和生成提示词。四段环境底声由 Sound 生成并在本地混音。上述资源与下列 Poly Haven 素材分开管理。

以下素材来自 [Poly Haven](https://polyhaven.com/license)，采用 CC0 许可。模型、材质与全景均已转为本地资源，运行时无需访问素材站。

## 暖灯书房

当前窗外城市和晚霞使用 [study-twilight.webp](study-twilight.webp)，生成方式与提示词见[造型记录](art-direction.md)。原有的上海外滩全景保存在项目中。

- [Mid Century Lounge Chair](https://polyhaven.com/a/mid_century_lounge_chair) · Kuutti Siitonen · study-chair.glb
- [Mantel Clock 01](https://polyhaven.com/a/mantel_clock_01) · Yann Kervran、Rico Cilliers · study-timepiece.glb
- [Book Encyclopedia Set 01](https://polyhaven.com/a/book_encyclopedia_set_01) · John Malcolm · study-library.glb
- [Potted Plant 01](https://polyhaven.com/a/potted_plant_01) · Rico Cilliers · study-plant.glb
- [American Walnut Veneer](https://polyhaven.com/a/american_walnut_veneer) · Jenelle van Heerden · study-walnut
- [Old Wooden Floor 01](https://polyhaven.com/a/old_wooden_floor_01) · Charlotte Baglioni、Dario Barresi · study-floor
- [Rough Linen](https://polyhaven.com/a/rough_linen) · colormass、Rico Cilliers · study-linen
- [Shanghai Bund](https://polyhaven.com/a/shanghai_bund) · Greg Zaal · study-shanghai.webp

## 黄昏海边

天光、海岛与侧岸远山使用 `inlet-gold.webp` 和 `inlet-shrine.webp`。另建的灯塔、电车、渔船和滨旋花随场景移动，水面计算反射、尾流与打水漂的波纹。

- [Kloppenheim 06 (Pure Sky)](https://polyhaven.com/a/kloppenheim_06_puresky) · Greg Zaal、Jarod Guest · sunset-radiance.webp 和 sunset-cirrus.webp
- [Damp Beach Sand 02](https://polyhaven.com/a/damp_beach_sand_02) · Dimitrios Savva · sunset-littoral.webp

## 清晨湖畔

当前远景使用 `morning-asagi.webp` 和 `morning-willow.webp`。旧庭院与木材的出处见[清晨湖畔素材说明](morning-credits.md)。

## 雨夜窗边

雨夜的远景由 `rain-shiore.webp` 等分层绘制。屋顶、廊檐、店铺、渡船和收音机分别建模，玻璃折射和雨滴分层渲染。窗台木材采用与暖灯书房相同的胡桃木纹，绿萝和书脊按叶片、书本分别映射纹理。
