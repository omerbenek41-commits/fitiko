/** output:'export' -> statik çıktı (out/). GitHub Pages, Netlify, Vercel vb. her yerde ücretsiz barındırılabilir. */
module.exports = {
  output: "export",
  // GitHub Pages gibi alt klasörde yayınlarken: NEXT_PUBLIC_BASE_PATH=/depo-adi
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
  images: { unoptimized: true },
  webpack(config) {
    // Demo modu, apps-script/Code.gs dosyasını tarayıcıda çalıştırmak için metin olarak içe aktarır
    config.module.rules.push({ test: /\.gs$/, type: "asset/source" });
    return config;
  },
};
