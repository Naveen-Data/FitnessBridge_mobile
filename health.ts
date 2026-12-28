import { requireOptionalNativeModule } from 'expo'
import { Platform } from 'react-native'

export const metrics = ['steps','activeCalories','heartRate','restingHeartRate','hrv','sleep','oxygen','weight','workout']
interface HealthModule {
  addListener(event: "changed",callback:()=>void):{remove():void}
  requestReadAccess():Promise<void>
  configureSync(url:string,token:string,enabled:boolean,anchors:Record<string,string>):Promise<string|null>
  syncNow():Promise<string>
  startWorkout(high:number,low:number):Promise<void>
  startBreak():Promise<void>
  workoutStatus():Promise<WorkoutStatus|null>
  stopWorkout():Promise<WorkoutStatus|null>
  addListener(event:"bluetoothHeartRate",callback:(event:{bpm:number;rrIntervals:number[]})=>void):{remove():void}
}
export type WorkoutStatus = { phase:'working'|'resting'; bpm:number; phaseSeconds:number; workSeconds:number; restSeconds:number; startedAt:number; periods:{work:number;rest:number}[]; signalAge?:number; problem?:string }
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
export const startWorkout = (high:number,low:number) => health().startWorkout(high,low)
export const startBreak = () => health().startBreak()
export const workoutStatus = () => optionalHealth()?.workoutStatus() ?? Promise.resolve(null)
export const stopWorkout = () => health().stopWorkout()
export function listenHeartRate(callback:(event:{bpm:number;rrIntervals:number[]})=>void): () => void {
  const native = optionalHealth()
  if (!native) return () => {}
  const subscription = native.addListener("bluetoothHeartRate",callback)
  return () => subscription.remove()
}
