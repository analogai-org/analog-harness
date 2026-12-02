/** Raster mark imports are embedded in the client bundle. */
declare module '*.png' {
  const url: string
  export default url
}

declare module '*.module.css' {
  const classes: Record<string, string>
  export default classes
}
