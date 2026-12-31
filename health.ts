import { requireOptionalNativeModule } from 'expo'
import { Platform } from 'react-native'

export const metrics = ['steps','activeCalories','heartRate','restingHeartRate','hrv','sleep','weight','workout']
interface HealthModule {
  addListener(event: "changed",callback:()=>void):{remove():void}
  requestReadAccess():Promise<void>
  configureSync(url:string,token:string,enabled:boolean,anchors:Record<string,string>):Promise<string|null>
  syncNow():Promise<string>
  startWorkout(activity:string,high:number,low:number,gps:boolean):Promise<void>
  routeImage(routes:number[][][],title:string,stats:string,maxHeartRate:number):Promise<string>
  pickPhotos(limit:number):Promise<PickedPhoto[]>
  startBreak():Promise<void>
  startSet():Promise<void>
  setRest(seconds:number):Promise<void>
  workoutStatus():Promise<WorkoutStatus|null>
  stopWorkout():Promise<WorkoutStatus|null>
  addListener(event:"bluetoothHeartRate",callback:(event:{bpm:number;rrIntervals:number[]})=>void):{remove():void}
}
export type WorkoutStatus = { activity:string; manual?:boolean; phase:'working'|'resting'; bpm:number; phaseSeconds:number; workSeconds:number; restSeconds:number; startedAt:number; periods:{work:number;rest:number}[]; signalAge?:number; problem?:string; distance?:number; climb?:number; maxSpeed?:number; averageBpm?:number; maxBpm?:number; movingSeconds?:number; heartBuckets?:Record<string,number>; route?:number[][]; routeProblem?:string }
const optionalHealth = () => Platform.OS === 'ios' ? requireOptionalNativeModule<HealthModule>('FitnessHealth') : null
function health() {
  const native = optionalHealth()
  if (!native) throw new Error('Apple Health requires the iPhone development build.')
  return native
}
export const requestReadAccess = () => health().requestReadAccess()
export const configureHealth = (url:string, token:string, enabled:boolean, anchors:Record<string,string>) => {
  const native = optionalHealth()
  return native ? native.configureSync(url, token, enabled, anchors) : Promise.resolve(null)
}
export const syncHealth = () => health().syncNow()
export function onHealthSynced(callback:()=>void): () => void {
  const native = optionalHealth()
  if (!native) return () => {}
  const subscription = native.addListener('changed', callback)
  return () => subscription.remove()
}
export const startWorkout = (activity:string,high:number,low:number,gps:boolean) => health().startWorkout(activity,high,low,gps)
export const routeImage = (routes:number[][][],title:string,stats:string,maxHeartRate=0) => health().routeImage(routes,title,stats,maxHeartRate)
/** A photo from the gallery as a data URL, with the barcodes seen in it. */
export type PickedPhoto = { image:string; codes:{data:string;type:string}[] }
export const canPickPhotos = () => !!optionalHealth()
/** Empty when nothing was chosen. */
export const pickPhotos = (limit:number) => health().pickPhotos(limit)
export const startBreak = () => health().startBreak()
export const startSet = () => health().startSet()
/** Alert when this much rest is over; 0 for none. */
export const setRest = (seconds:number) => health().setRest(seconds)
export const workoutStatus = () => optionalHealth()?.workoutStatus() ?? Promise.resolve(null)
export const stopWorkout = () => health().stopWorkout()
export function listenHeartRate(callback:(event:{bpm:number;rrIntervals:number[]})=>void): () => void {
  const native = optionalHealth()
  if (!native) return () => {}
  const subscription = native.addListener("bluetoothHeartRate",callback)
  return () => subscription.remove()
}
