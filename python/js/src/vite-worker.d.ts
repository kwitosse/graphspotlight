declare module '@graphspotlight/layouts/force-worker?worker&inline' {
  const LayoutWorker: new (options?: { name?: string }) => Worker
  export default LayoutWorker
}
