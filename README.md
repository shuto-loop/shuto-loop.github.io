# 首都高一圈 / 首都高ぐるっと一周 / Shuto loop planner

https://shuto-loop.github.io/

从你现在的位置出发，选路线（C1、C2、JDM 经典，或勾选彩虹桥、大黑PA、横滨湾大桥等地点），规划从最近入口上首都高、跑完再回来的路线。网页自带语音导航：一般道路逐个路口、车道、一時停止提醒，首都高每个 JCT 和出口、测速摄像头预告。

- 一般道路的路线在浏览器里计算（`router.js`），位置不会发出去；路网数据加载失败时才改用 FOSSGIS 的 Valhalla 服务。
- 道路数据 © OpenStreetMap contributors（ODbL）。底图：OpenFreeMap © OpenMapTiles。地图引擎：MapLibre GL JS（BSD）。
- 一時停止、单行、禁止转弯、限速、按时段禁行：「交通規制情報」（公益財団法人日本道路交通情報センター、https://www.jartic.or.jp/service/opendata/ 、2026 年 10 月版，2026-12-22 利用）を加工して作成。
- 路上以实际标志标线为准。
