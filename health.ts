import { requireOptionalNativeModule } from 'expo'
import { Platform } from 'react-native'

export const metrics = ['steps','activeCalories','heartRate','restingHeartRate','hrv','sleep','oxygen','weight','workout']
type Page = {samples: Record<string, unknown>[],deletedIds:string[],nextAnchor:string,hasMore:boolean}
interface HealthModule {
  addListener(event: "changed",callback:()=>void):{remove():void}
  requestReadAccess():Promise<void>
  readPage(metric:string, anchor:string|null, limit:number):Promise<Page>
  enableBackground():Promise<void>
  scanBluetooth():Promise<{name:string;identifier:string}>
  stopBluetooth():Promise<void>
  restoreBluetooth():Promise<boolean>
  addListener(event:"bluetoothHeartRate",callback:(event:{bpm:number;rrIntervals:number[]})=>void):{remove():void}
  addListener(event:"bluetoothStatus",callback:(event:{state:string;message:string})=>void):{remove():void}
}
function health() {
  const native = Platform.OS === 'ios' && requireOptionalNativeModule<HealthModule>('FitnessHealth')
  if (!native) throw new Error('Apple Health requires the iPhone development build.')
  return native
}
export const requestReadAccess = () => health().requestReadAccess()
export const readPage = (metric:string, anchor:string|null, limit:number) => health().readPage(metric,anchor,limit)
let subscription: {remove():void} | undefined
export async function enableBackground(callback:()=>void) {
  const native = health()
  subscription?.remove()
  subscription = native.addListener('changed',callback)
  await native.enableBackground()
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
