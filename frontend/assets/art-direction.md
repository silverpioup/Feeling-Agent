# Feeling Agent 的角色和四景

## 造型

从本项目的三套 VRM 出发。运行时在中性网格及其对应表情上做一致的形变，重塑颌面、眼周与头发轮廓。保留原骨架、发丝弹簧和口型通道。梳辫、花饰、眼镜、蝴蝶结和耳边挂饰跟着头骨运动。衣襟、纽扣、饰带与拉链使用服装的骨骼权重。口腔、虹膜、眼白、头发、肌肤与织物分别着色。

- 澄穿奶油色开衫。她会扶住袖子，拨开鬓发，把手收回到衣襟边。
- 林涧戴细框眼镜。拉链、抽绳和胸袋强调外套的结构。他的手势幅度小，有停顿。
- 暖阳有星形挂饰、双马尾与饰链。她会轻合双手，双手挥动时会错开节拍。

发簪、镜框和星星坠子可以单独点击。角色会将手指移到随头部运动的配饰上，再放回。在本机模式中也能直接用语言请他们做相应的动作。眼睑边缘和口腔分别随表情与开口更新。说话时用音频播放时钟对齐表情和动作，用音高起伏影响抬眉和颈部。手臂与布料之间用关节和姿势修正处理，极端角度仍可能穿插。

细发沿原始发束提取，跟随同一套蒙皮权重。将一根细发投影到像素后，根据真实宽度估算覆盖率。相机拉远后，发丝变淡，减少眉眼周围的断点。每套骨架将这些细发合并绘制。

手掌与衣料接触时，按每根手指的三段骨骼算局部遮挡。澄的两手相叠时共享呼吸起伏，林涧搭住衣袖时小指保持弯曲。暖阳的项链沿衣领越过滚边，在后颈扣合，链节以交错的角度排列。针织衫的木扣有贯穿的针孔和两道交叠的线。

## Blender 工程与网页渲染

在项目根目录运行以下命令可以重建这些部件。已在 Blender 4.3.2 后台模式检查过。不要用这些命令覆盖自己修改过的同名工程。

```powershell
blender --background --factory-startup --python scripts/build_expression_study.py
blender --background --factory-startup --python scripts/build_fittings.py
blender --background --factory-startup --python scripts/build_study.py
blender --background --factory-startup --python scripts/build_room_pieces.py
blender --background --factory-startup --python scripts/build_koi.py
```

可编辑文件保存在 `outputs/atelier`。页面直接加载导出的局部形变、网格和材质数据，无需在聊天时打开 Blender。

- `Expressions.blend` 保存三人的面部网格和形态键。载入时比较原网格摘要，匹配后将额外的四组形变加入角色的脸部和口腔网格。角色自己的表情通道仍可独立控制。上唇和下唇的距离参与口腔内壁与舌面的着色，眼眶、眼睑、瞳孔和镜片分别受光。
- `PersonalFittings.blend` 存放茉莉花、釉色叶片、四孔木扣、金属拉链头和星坠。服装五金对齐针脚位置并沿用衣料采样点的骨骼权重，抽绳和拉链齿以三维弧长排布。
- `LivingObjects.blend` 里是台灯包边和玉坠、晴天娃娃、玻璃风铃和带结网的玻璃浮球。网页在各自的悬挂点装配模型。点灯时，书桌的点光源、灯罩透光、皮肤反弹光与瞳孔大小同步改变。四景的碰撞音用 Web Audio 生成。
- `Nishiki.blend` 存放锦鲤的身体、鳃盖、鱼鳍、眼睛和触须。页面用三个实例表现不同的游速、体型和花纹。鳍和尾部随游动弯曲，在独立的水下通道中把顶点投向折射后的出水点，最后与水面波纹和朱桥倒影混合。

## 取景

书房留出一块窗外天空，让落日、城市灯光和近处的阅读灯形成不同距离的亮部。雨夜把视线引向玻璃上的水和窗台上摆动的晴天娃娃。海边以沿岸列车与灯塔为尺度参照。湖畔用朱桥接住背景的绿，用风铃和飞蝶表现近处的微风。程序模拟风、雨和波形。室外水面单独绘制地标的反射，反射通道与远景素材的分辨率独立于最终画面。

## 公开制作参考

- [Cygames 的角色表情制作](https://magazine.cygames.co.jp/archives/14355/)
- [Arc System Works 谈动画风格与三维表现](https://www.unrealengine.com/developer-interviews/how-guilty-gear--strive--hits-an-ultra-combo-with-groundbreaking-visuals-and-gameplay)
- [Unity Toon Shader 的发丝反光](https://docs.unity3d.com/ja/Packages/com.unity.toonshader%400.8/manual/AngelRing.html)
- [CGWORLD 的三维动画制作报道](https://cgworld.jp/article/202404-shinyanime.html)
- [STUDIO4℃《海兽之子》的海面制作](https://cgworld.jp/feature/201907-kaiju-no-kodomo02.html)

这些制作案例用于研究表情、分区材质、动画用光和水面的处理方法。角色和布景来自项目自身与[素材记录](world-credits.md)列出的资源。

## 书房窗外远景

使用内置 imagegen 文生图模式。生成的远景转为本地 [study-twilight.webp](study-twilight.webp)，仅用于远处城市和天空。书房、窗框、花盆、摆饰、列车运动与窗外灯光由场景代码处理。

### 生成提示词

A very wide panoramic 2:1 original painted background plate for a high-end Japanese animated feature film, distant view over a small Japanese hillside city at luminous violet dusk, as seen from the elevated third floor, looking out directly at the landscape. No room or window visible. The ENTIRE upper 55 percent of the artwork is wonderful limpid, layered rose apricot cumulus clouds catching last warm light against lavender and deep cornflower twilight overhead, shade of lilac in the shadows, delicate pink vapor trails, streaks of gold near horizon around 58% across the image. The sun itself has just set, no visible orb. A few staggered ridges of distant blue indigo mountains, past a very densely detailed, delicately lit sloping neighborhood with a lattice of amber and cool illuminated windows. Clay and slate roofs of characterful Japanese houses, utility wires below the horizon only, an elegant openwork red radio mast and tiny lights on the right side. Charming everyday world of a small town. Precise, intricate hand-drawn Japanese animation background painting with gorgeous gradients and extraordinarily crisp draughtsmanship, atmospheric perspective, beautifully designed shapes, evocative balance of peach sky over periwinkle-blue shadow. No framing elements, no plants or buildings at the sides taller than the mountains, no interior, no people, no lettering, no UI, no watermarks, no dark margins. Full-bleed illustration. Maximize wide panoramic resolution.

### 日落海湾的远山与天光

采用方向投影和线性色彩还原，天空、浪面与滩涂以同一光源方向采样。

内置 ImageGen · 文本生成 · [项目 WebP](inlet-gold.webp)

采用的提示词如下。

> An original panoramic high-end Japanese theatrical animation background art asset of a gorgeously intricate coastal Japanese seaside town in the last 15 minutes before sundown. A dramatically wide 2.8:1 landscape frame. As close to reality as possible with a hand-drawn precision of sensitive animation art direction, filmic contrast, delicately painted anime shapes, precise perspective, sunlight catching the edges of tiny houses, sharp details. Our eye is one meter above sea level looking horizontally across a narrow bay, a normal low beach viewpoint, NOT looking down. The low forested coastal capes and Shikoku-like, undulating layered blue mountains frame the horizon on far left and far right and recede towards a gap to the sea. On the left headland is a lovingly detailed steeply climbing traditional fishing town full of small tiled slate roofs, overhead power lines, a few antennas, tiny warm lit windows in dense coastal forest and rocky promontories, atmospheric scale. Right promontory more distant. About 65 percent of the image is an absolutely breathtaking sky. A deeply saturated cool ultramarine and rich turquoise blue overhead with tremendous towering soft summer cumulus clouds whose sun-facing edges glow luminous honey, with coral and peach and lavender shadows, gorgeous elongated contrails, changing to intense GOLD at the horizon. A glowing, low, distinct little yellow-white disk of the sun precisely at x=64% y=55%, backlighting the water. The ocean extends across the entire bottom twenty eight percent of the picture, dark indigo and cobalt, glittering gold below sun. Waterline horizontal. No shore or vegetation near camera and absolutely no people, logos, text, no bridge, no rail tracks, no boats, no landmarks like a lighthouse, no frame. This is the distant town and sky ONLY. Dense, realistic, ravishing cinematography of an actual seaside presented through a sophisticated Japanese animation film background, no 3D primitives, no pastel wash, no artificial bloom. Top quality production background art.

### 海湾侧岸

侧转时露出的石岸和渔港。近处的列车和灯塔在三维空间中移动或转动灯光。

内置 ImageGen · 参考同项目的海湾原图，另绘侧景 · [项目 WebP](inlet-shrine.webp)

采用的提示词如下。

> Create an entirely new alternate camera direction for this same bay, using the reference for continuity of palette, painterly anime background style and lighting. The shot is turned 165 degrees away from the sun and the scene reveals the OTHER shore of the cove. New wide 2.8:1 aspect ratio panoramic cinema background. Near the far left edge, distant low blue mountains below a rich glowing peach blue sky. Following them to the right is a dramatic forested rocky cliff catching gorgeous shafts of low honey pink light from offscreen LEFT and rising until it reaches the middle of the frame. Halfway across the image, little coastal pines on high crags and tiny white houses nestle between the incandescent tree tops. Stepped wooden fishing houses and a small shrine with vermilion torii under the hillside form a magical little cove towards the right. The entire rightmost third is a very detailed JAPANESE SEASIDE FISHING TOWN of tiled roofs, little telephone lines, stone walls along the waters' edge and glowing windows, ascending a forested hillside all the way to the right edge. Small moored boats by a jetty. Make the image a textured, intricate, hyper-detailed place which looks REAL and tangible, laid out with a sophisticated, lyrical hand-drawn anime film style. Sapphire, turquoise, gold, muted green, hints of vermilion. Consistent summer afternoon cumulus, blue upper sky with glowing cream-coral clouds at the edges, the light is coming from behind the camera, NOT in the frame. Keep camera exactly level one meter above the open water, boat view, distant shore on a horizontal line at y=78% with deep indigo small waves filling just bottom 22%. At far left of image distant hills and an open horizon. At far right edge the hillside spans 45% of the height. No visible sun, NO foreground, no large ships, people, text, no train tracks, no watermarks, no floating lanterns, no panels.

### 旧书的装帧

20 种封面侧脊各自映射到弧形书脊，两块封面和纸页切口均按实际厚度建模。

内置 ImageGen · 文本生成 · [项目 WebP](study-imprints.webp)

采用的提示词如下。

> An original professional texture atlas for a Japanese animation film's antique bookshop. Extra wide 2.7:1 landscape frame. Carefully lit, straight-on orthographic flat scan (flattened diffuse colour) of exactly TWENTY distinct vintage Japanese book SPINES, arranged in ONE horizontal row. Every spine is seen absolutely flat, parallel, upright, equal width, all from the very top to the very bottom of the image, edge to edge touching with no gaps. No bookshelf, no other objects, no margins, no perspective, no curvature, no shine, no shadows, no borders outside of the spines. All the spines have the same height. An exquisite array of charming printed Japanese botanical volumes, literary cloth bindings, nostalgic old linen book spines, colourful early Shōwa paperbacks, graphic two-colour woodcuts, entomology, railway art, folklore, stars, night skies, seabirds, fishing towns, tea flowers and leaves. Elegant hand lettered Japanese titles in vertical Japanese type on ivory, pale dusty sky-blue or warm sand, wine, olive, spruce teal green, tomato red, navy, sunflower ochre or a dark natural cloth. A few white cream paper labels near the feet, some restrained brass-foil stamping and small publisher marks. Lots of variety, little intricate illustrations on only some of the book spines, paper wear, delicate ink texture and small stylish linework. Slightly weathered vintage book design in a variety of shades, not dusty. Very detailed, tactile and beautiful, printed Japanese illustration. Flat digital scan so each of these twenty bindings can wrap a separate 3D book.

### 山茶手记

翻起的书页、灯罩印花和瓷杯上的山茶花来自同一幅图。

内置 ImageGen · 文本生成 · [项目 WebP](study-camellia.webp)

采用的提示词如下。

> An exquisite original pressed botanical study painted in traditional Japanese coloured ink, the two facing pages of an antique Japanese field notebook, presented as ONE absolutely flat, edge-to-edge diffuse scan for a book texture. Portrait page proportions but both pages together make a landscape format, 1.44:1 aspect ratio. No spine, no crease, no shadows, no perspective, no visible book edges. Full bleed, warm off-white aged fine washi paper. Beautiful antique line drawings and delicate translucent scientific watercolour. At the LEFT exactly between x 3% and 47%, one gorgeous, lush asymmetrical botanical drawing of three deep scarlet camellia blossoms with yellow stamens and buds, glossy elegant forest and blue-green leaves and slender umber branches resting on the paper. The richly coloured camellia branch fills that whole left page height with breathing room, NO lettering on the left. On the RIGHT ONLY, little scientific sketches of stamens and a single pale flower cut in half, a charming hand-drawn sparrow perched on a camellia branch near the lower right corner, and discreet columns of finely brushed tiny hand-written Japanese field notes running vertically. A little handmade vermilion seal. Nothing crosses the centre fold. Subtle soft paper grain and fine archival flecks. Very finely detailed vintage Japanese botanical illustration, believable real pigment and exquisitely felt human touch like a quiet moment in a theatrical animation film. No huge letters, no numerals, no labels, no dividers, no black border, no photographed objects.

### 雨港的中央灯塔

远港与云层的环形投影，水面反射、雨滴折射和近岸单独绘制。

内置 ImageGen · 文本生成 · [项目 WebP](rain-shiore.webp)

采用的提示词如下。

> A very wide 2.75:1 original hand painted background panorama for a contemporary Japanese animated feature film, an almost photographic sense of place. Blue hour in a very rainy Japanese port city across a narrow inlet. It has just gotten dark. At x=66% there is one beautiful tapered vermilion steel lattice observation tower crowned with a golden ring of lights, a penlight of warmth and hope, reflected on deep blue water. The shore climbs the high mountain on the LEFT with an incredible density of little Japanese houses, warm window lights like hundreds of fireflies running up many levels. On the right behind the tower the beautiful skyline of the modern business district with varied, human scale, terraced buildings, a brighter cluster of lights and a few glass high rises. Flat horizontal shoreline stretches across entire picture at 75 percent height. Eye level on the opposite low bank. Inky ultramarine and jade teal sky above has magnificent towering deep rich storm clouds parting just enough to reveal a streak of turquoise-violet in the distance. A veil of mist hides the high peaks and distant buildings. Richly luminous windows glowing amber, soft reds and opal aquamarine, commercial glows, power lines, layers of hazy mountain silhouettes. Varied glowing pinpoints from streetlights line the quayside, rows of old warehouses with tiled roofs and tiny gabled shops. Narrow vertical streaks of warm and cool lights glimmer in an exceptionally detailed shimmering deep ultramarine reflective harbour filling the bottom 25%. Cinematic contrast and saturated nighttime blues punctuated by warm gold. Painstaking Japanese animation art direction, extraordinary linework and production detail. It feels vividly REAL. Delicate and clear, sophisticated atmosphere and high dynamic range. No big moon. No boats, no bridge or foreground, no windows near viewer, no camera drops, no umbrellas, NO extra framing, people, title or type or logos, no storyboard or letterbox.

### 港边的三间商铺

二层店铺的木窗、临街陈列和招牌。屋瓦、栏杆、檐灯及线路另外建模。

内置 ImageGen · 文本生成 · [项目 WebP](rain-fronts.webp)

采用的提示词如下。

> Create an original art production asset sheet. A single wide landscape 2.65:1 perfectly ORTHOGRAPHIC, FRONT ELEVATION, straight-on night texture of the facades of THREE immediately adjoining Japanese historic two-storey machiya shops with weathered dark wood, aged indigo roof tiles and warm luminous ochre light from inside their ground floor shop windows. Every pixel of the image is the front walls and windows and doors of buildings. Crop tight to the eaves at top and to the doorstep at bottom. NO sky, no street, no ground planes, no perspective, no corners or wall depth, no side view at all, no people, NO rain, NO cables or street poles or foreground objects. Like a straight unwound strip of buildings, undistorted flat horizontal lines viewed with a long telephoto lens facing the exact middle of the row. Three entire houses each taking up a third of the frame all the way from left edge to right, each with a ground floor and a differently detailed upper residential floor. All levels line up. A narrow strip of blue slate tiled eaves in the middle between shops and their upstairs windows. Late evening light, deep navy shaded wooden lattice and glowing orange gold and soft amber lights from inside. Sophisticated, realistic and grounded Japanese anime film background art, intricate traces of daily human life. Left third is a dark timber traditional soba shop with deep indigo noren short split curtain over the door and display of bowls in its window, and dark wooden latticework upstairs with a few warm lit panes. Middle third is a softly lit early Showa coffee and pastry house with a cream cladded upper floor, a gilded transom, moss green awning, large square panes, warm amber glowing bakery cases and stained-glass and vintage pastel jars on display, no signs except a tiny gold 喫茶 on glass. Right third is a more rustic vermilion izakaya, its shop front glowing vermilion lanterns and menu strips behind the glass, one white noren curtain. Make detailed tile patterns, rain wear patina, traditional wood frames, decorative wrought trim, some street planters, shop interiors and weathered store signage. Extraordinary visual craftsmanship, photorealistic hand painted anime background with tactile texture, crisp and clear. No modern cars, no page border, no floating text, no outlines around buildings, no title, no watermarks.

### 浅葱湖的远岸

远岸的茶室、松林与山谷。近岸朱桥、露台、风铃、锦鲤以及水面随视角和时间变化。

内置 ImageGen · 文本生成 · [项目 WebP](morning-asagi.webp)

采用的提示词如下。

> Create a single very wide horizontal 2.7:1 panoramic background plate for a high-end ORIGINAL Japanese animated feature. Exquisitely detailed gouache and digital background painting informed by real photography, tender natural cinematic lighting. A distant late-spring forested lakeshore at daybreak, looking straight across the deep jade water of a private garden pond in the mountains of Japan. The opposite bank runs absolutely horizontally across the entire picture 71% of the way down the frame. WATER occupies only the bottom 29% and includes the soft reflection of the distant shore. No close foreground elements of any kind. Nothing on the surface. Far shore is approximately 60 metres away. Luminous layers of translucent cool blue and lavender evergreen mountain silhouettes, pale mist rising between distant forested ridges. Through the gap, ivory and pale warm apricot morning sun from upper right (65% across the frame and 25% down). Narrow crepuscular shafts of warm sunlight cut across the cool blue-green trees, backlight glowing little maple leaves of yellow-green jade and fresh tea green, glimpses of peach and robin egg blue sky. At 34% across, on the opposite bank, is a SINGLE small and very beautiful historic Japanese timber teahouse, dark charcoal roof tiles with lifted corners, tatami veranda and shoji, sliding screens half open to the light. Thin curl of morning cooking smoke drifts up in the breeze. The little house is about 13% of the width of the image. Its dark structure stands out against the sunlit fresh green forest. Some small banks of pale pink and magenta azaleas, mossy boulders at the shoreline. Rich layers of finely brushed tiny foliage, individual lively silhouettes of old twisting pine trees, ancient red cedars and japanese maples. Blue-green atmospheric perspective, varied shadow shapes and leaf translucency. Delicate, intensely alive, restful. Light pools that lead the eye back to a serene luminous misty centre, NOT garish, NOT crunchy. Premium animation art department quality with nuanced translucent washes and a perfect sense of light and scale. NO bridge, boats, foreground, railings, structures except the tiny teahouse, cherry blossom trees, birds, people, text, borders or watermark. No framing leaves across the sky. Do not paint a sun disc; use natural glow.

### 溪瀑和垂柳两岸

参考《浅葱湖的远岸》原图另绘两侧的落水和柳林。溪流、柳叶和水波分别随仿真钟运动。

内置 ImageGen · 参考同项目的远岸原图，另绘侧景 · [项目 WebP](morning-willow.webp)

采用的提示词如下。

> Create a matching very wide new scene, for the OTHER BANKS to the left and right of this same lake. It must look like another view in the same animated film, facing along a richly wooded shore, viewed at eye level from the middle of the lake. Match the lighting, scale, composition of shore versus water, colors, artistic brushwork, and horizontal wide 2.7:1 format. Edge to edge, no split. The shoreline must be absolutely straight and horizontal at 78% down the image as in the supplied picture. No buildings or houses AT ALL, no bridges, sun, platforms, boats or animals or framing foliage. At LEFT third, a small rocky white waterfall comes down a wooded hill, at about 31% across. At RIGHT, large weeping willow trees that stand on the distant shore with hanging branches above the still water and a small black stone garden lantern. Vary the trees: mossy old Japanese pines, dark green sugi, yellower maple leaves near the water level. Vivid spots of pink azalea, fragmented sunlight glints, incredibly intricate luminous hand painted leaf detail. The central 14% of the frame has two tall ancient cedars echoing the left and right borders of the reference, and is darker green. The blue ridges in the distance peek through the gap in trees above the left waterfall and at far right. Reflected cool teal lake water at bottom filling 22% of the image. No text or watermark. Wide landscape.
