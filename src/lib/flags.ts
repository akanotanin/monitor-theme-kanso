// 旗面本身的比例（宽 ÷ 高）。旗帜文件默认是 36×36 画布上居中的 36×26 旗面（4:3 的
// 卡位正好用 object-cover 裁掉上下空白）；但 CH 瑞士 / VA 梵蒂冈是 26×26 的方旗、
// BE 比利时是 30×26 的窄旗、NP 尼泊尔是 20×26 的非矩形双三角旗 —— 这四个文件的
// viewBox 已裁到旗面本身（public/flags/<CC>.svg）。方旗 / 窄旗 / 异形旗要按高度定宽，
// 否则硬塞进 24×18 的框，object-cover 会在两侧露出一圈透明、缩成中间一小块。
const FLAG_ASPECT: Record<string, number> = {
  CH: 26 / 26,
  VA: 26 / 26,
  BE: 30 / 26,
  NP: 20 / 26,
}
// 常规旗在组件里的默认框：24×18（4:3）。
const DEFAULT_ASPECT = 24 / 18

/** 方旗 / 窄旗 / 异形旗按高度算出来的宽度（px）；常规旗返回 undefined，沿用组件默认的 24×18 框。 */
export function flagWidth(code: string, height: number): number | undefined {
  // 只认表里自己的键：`toString` / `constructor` 这类原型上的名字不能取出来当比例用。
  if (!Object.hasOwn(FLAG_ASPECT, code)) return undefined
  const ratio = FLAG_ASPECT[code]
  if (Math.abs(ratio - DEFAULT_ASPECT) < 0.01) return undefined
  return Math.round(ratio * height * 100) / 100
}
