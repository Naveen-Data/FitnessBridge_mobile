import { BarcodeType, Camera, CameraView, useCameraPermissions } from "expo-camera";
import React, { useRef, useState } from "react";
import { KeyboardAvoidingView, Linking, Modal, Platform, View } from "react-native";
import { productCode } from "./foods";
import { Button, Field, Label, Link, row, Theme } from "./ui";

// iPhones report UPC-A as EAN-13.
const barcodeTypes: BarcodeType[] = ["ean13", "ean8", "upc_e", "itf14", "code128", "datamatrix", "qr"];
let listening: { remove: () => void } | null = null;

/** Open Apple's own scanner. False when it cannot be used, so the caller shows ours. */
export async function systemScan(onCode: (code: string) => void, onUnusable: () => void) {
  if (Platform.OS !== "ios" || !CameraView.isModernBarcodeScannerAvailable) return false;
  if (!(await Camera.requestCameraPermissionsAsync()).granted) return false;
  listening?.remove(); // left over when the last scan was swiped away
  let giveUp: ReturnType<typeof setTimeout> | undefined;
  const subscription = CameraView.onModernBarcodeScanned(({ data, type }) => {
    if (listening !== subscription) return;
    const finish = (then: () => void) => {
      clearTimeout(giveUp);
      if (listening !== subscription) return;
      subscription.remove();
      listening = null;
      void CameraView.dismissScanner().finally(then);
    };
    const code = productCode(data ?? "", type);
    if (code) finish(() => onCode(code));
    // The packet may also have a proper barcode, so leave a moment to find it.
    else giveUp ??= setTimeout(() => finish(onUnusable), 5000);
  });
  listening = subscription;
  try {
    await CameraView.launchScanner({ barcodeTypes, isHighlightingEnabled: true });
    return true;
  } catch {
    listening?.remove();
    listening = null;
    return false;
  }
}

type Props = {
  /** "code" reads a barcode; "label" takes photos of the packet. */
  mode: "code" | "label";
  onCode: (code: string) => void;
  onPhotos: (photos: string[]) => void;
  close: () => void;
};

export function Scanner({ mode, onCode, onPhotos, close }: Props) {
  const c = React.useContext(Theme);
  const [permission, ask] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const done = useRef(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [taking, setTaking] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");

  function found(code: string) {
    // The camera reports the same barcode many times a second.
    if (done.current) return;
    if (!/^\d{8,14}$/.test(code)) { setError("A barcode has 8 to 14 digits."); return; }
    done.current = true;
    onCode(code);
  }
  async function take() {
    if (taking) return;
    setTaking(true);
    setError("");
    try {
      const picture = await camera.current?.takePictureAsync({ base64: true, quality: 0.5 });
      if (!picture?.base64) throw new Error();
      const image = picture.base64.startsWith("data:") ? picture.base64 : "data:image/jpeg;base64," + picture.base64;
      setPhotos((current) => [...current, image]);
    } catch {
      setError("The photo could not be taken. Try again.");
    } finally {
      setTaking(false);
    }
  }

  return (
    <Modal animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg, paddingTop: 60, paddingBottom: 36, paddingHorizontal: 18, gap: 14 }}>
        <View style={{ ...row, justifyContent: "space-between" }}>
          <Label bold size={20}>{mode === "code" ? "Scan a barcode" : "Photograph the packet"}</Label>
          <Link title="Close" action={close} />
        </View>
        <Label muted>{mode === "code" ? "Point the camera at the barcode."
          : !photos.length ? "Fill the frame with the nutrition table, flat and in good light."
          : photos.length === 1 ? "Got the table. Add the front of the packet for its name, or read it now." : `${photos.length} photos taken.`}</Label>
        {permission?.granted
          ? <CameraView ref={camera} style={{ flex: 1, borderRadius: 18, overflow: "hidden" }} facing="back"
              pictureSize={Platform.OS === "ios" && mode === "label" ? "1920x1080" : undefined}
              barcodeScannerSettings={mode === "code" ? { barcodeTypes } : undefined}
              onBarcodeScanned={mode === "code" ? ({ data, type }) => { const code = productCode(data, type); if (code) found(code); } : undefined} />
          : <View style={{ flex: 1, justifyContent: "center", gap: 12 }}>
              <Label>{permission?.canAskAgain === false ? "Camera access is off for FitnessBridge." : "FitnessBridge needs the camera to read packets."}</Label>
              <Button title={permission?.canAskAgain === false ? "Open iPhone Settings" : "Allow camera"} action={() => void (permission?.canAskAgain === false ? Linking.openSettings() : ask())} />
            </View>}
        {!!error && <Label color={c.error}>{error}</Label>}
        {mode === "code"
          ? <View style={{ ...row, alignItems: "flex-end" }}>
              <Field title="Or type the number" number value={typed} set={setTyped} />
              <Button secondary title="Find" action={() => found(typed.trim())} />
            </View>
          : <>
              {permission?.granted && photos.length < 3 && <Button secondary={!!photos.length} title={taking ? "Taking…" : photos.length ? "Take another photo" : "Take photo"} action={() => void take()} />}
              {!!photos.length && <Button title="Read the label" action={() => onPhotos(photos)} />}
            </>}
      </KeyboardAvoidingView>
    </Modal>
  );
}
