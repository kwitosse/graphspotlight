import { processJob, type Job } from './import-data'

self.onmessage = async (event: MessageEvent<Job>) => {
  self.postMessage(await processJob(event.data))
}
