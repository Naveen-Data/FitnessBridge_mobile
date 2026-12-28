import { requireOptionalNativeModule } from 'expo'
import { Platform } from 'react-native'

export const metrics = ['steps','activeCalories','heartRate','restingHeartRate','hrv','sleep','oxygen','weight','workout']
interface HealthModule {
  addListener(event: "changed",callback:()=>void):{remove():void}
  requestReadAccess():Promise<void>
  configureSync(url:string,token:string,enabled:boolean,anchors:Record<string,string>):Promise<string|null>
  syncNow():Promise<string>
  scanBluetooth():Promise<{name:string;identifier:string}>
  stopBluetooth():Promise<void>
  restoreBluetooth():Promise<boolean>
  addListener(event:"bluetoothHeartRate",callback:(event:{bpm:number;rrIntervals:number[]})=>void):{remove():void}
  addListener(event:"bluetoothStatus",callback:(event:{state:string;message:string})=>void):{remove():void}
}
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
export const scanBluetooth = () => health().scanBluetooth()
export const stopBluetooth = () => health().stopBluetooth()
export const restoreBluetooth = () => health().restoreBluetooth()
export function listenBluetooth(onRate:(event:{bpm:number;rrIntervals:number[]})=>void,onStatus:(event:{state:string;message:string})=>void) {
  const native = health()
  const rate = native.addListener("bluetoothHeartRate",onRate)
  const status = native.addListener("bluetoothStatus",onStatus)
  return () => { rate.remove(); status.remove() }
}
