import { BarcodeType, Camera, CameraView, useCameraPermissions } from "expo-camera";
import React, { useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Linking, Modal, Platform, View } from "react-native";
import { canPickPhotos, PickedPhoto, pickPhotos } from "../health";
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

/** The first product number in the barcodes of these photos. */
export const codeIn = (photos: PickedPhoto[]) => photos.flatMap((photo) => photo.codes).map(({ data, type }) => productCode(data, type)).find(Boolean) ?? null;
export const noCode = "No product barcode was found in that photo. Choose one where the stripes are sharp and fully visible.";

/** The photos of a packet, each with its number and, while they can still change, a Remove link. */
export function Photos({ photos, remove }: { photos: string[]; remove?: (index: number) => void }) {
  if (!photos.length) return null;
  return (
    <View style={{ ...row, alignItems: "flex-start" }}>
      {photos.map((uri, index) => <View key={index} style={{ gap: 4, alignItems: "center" }}>
        <Image source={{ uri }} accessibilityLabel={`Photo ${index + 1}`} style={{ width: 72, height: 96, borderRadius: 10 }} />
        {remove ? <Link icon="Close" title={`Remove ${index + 1}`} action={() => remove(index)} /> : <Label muted size={12}>Photo {index + 1}</Label>}
      </View>)}
    </View>
  );
}

type Props = {
  /** "code" reads a barcode; "label" takes photos of the packet. */
  mode: "code" | "label";
  onCode: (code: string) => void;
  onPhotos: (photos: string[]) => void;
  /** Photos already taken of this packet. */
  taken: string[];
  close: () => void;
  /** For photos of something other than a packet. */
  title?: string;
  hint?: string;
};

export function Scanner({ mode, onCode, onPhotos, taken, close, title, hint }: Props) {
  const c = React.useContext(Theme);
  const [permission, ask] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const done = useRef(false);
  const [photos, setPhotos] = useState(taken);
  const [taking, setTaking] = useState<"camera" | "gallery" | null>(null);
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
    setTaking("camera");
    setError("");
    try {
      const picture = await camera.current?.takePictureAsync({ base64: true, quality: 0.5 });
      if (!picture?.base64) throw new Error();
      const image = picture.base64.startsWith("data:") ? picture.base64 : "data:image/jpeg;base64," + picture.base64;
      setPhotos((current) => [...current, image]);
    } catch {
      setError("The photo could not be taken. Try again.");
    } finally {
      setTaking(null);
    }
  }
  async function choose() {
    if (taking) return;
    setTaking("gallery");
    setError("");
    try {
      const picked = await pickPhotos(mode === "code" ? 1 : 3 - photos.length);
      if (mode === "label") setPhotos((current) => [...current, ...picked.map((photo) => photo.image)]);
      else if (picked.length) {
        const code = codeIn(picked);
        if (code) found(code); else setError(noCode);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "The photo could not be opened.");
    } finally {
      setTaking(null);
    }
  }
  const gallery = canPickPhotos() && photos.length < 3 && <Button secondary title={taking === "gallery" ? "Opening…" : "Choose from gallery"} action={() => void choose()} />;

  return (
    <Modal animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg, paddingTop: 60, paddingHorizontal: 18, gap: 14 }}>
        <View style={{ ...row, justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}><Label bold size={20}>{title ?? (mode === "code" ? "Scan a barcode" : "Photograph the packet")}</Label></View>
          <Link icon="Close" title="Close" action={close} />
        </View>
        <Label muted>{mode === "code" ? "Point the camera at the barcode."
          : hint && photos.length < 2 ? hint
          : !photos.length ? "Fill the frame with the nutrition table, flat and in good light."
          : photos.length === 1 ? "Got the table. Add the front for its name and the side with the barcode, or read it now." : `${photos.length} of 3 photos added. All of them are read together.`}</Label>
        {permission?.granted
          ? <CameraView ref={camera} style={{ flex: 1, borderRadius: 18, overflow: "hidden" }} facing="back"
              pictureSize={Platform.OS === "ios" && mode === "label" ? "1920x1080" : undefined}
              barcodeScannerSettings={mode === "code" ? { barcodeTypes } : undefined}
              onBarcodeScanned={mode === "code" ? ({ data, type }) => { const code = productCode(data, type); if (code) found(code); } : undefined} />
          : <View style={{ flex: 1, justifyContent: "center", gap: 12 }}>
              <Label>{permission?.canAskAgain === false ? "Camera access is off for FitnessBridge." : "FitnessBridge needs the camera to take photos."}</Label>
              <Button title={permission?.canAskAgain === false ? "Open iPhone Settings" : "Allow camera"} action={() => void (permission?.canAskAgain === false ? Linking.openSettings() : ask())} />
            </View>}
        {!!error && <Label color={c.error}>{error}</Label>}
        {mode === "code"
          ? <>
              {gallery}
              <View style={{ ...row, alignItems: "flex-end" }}>
                <Field title="Or type the number" number value={typed} set={setTyped} />
                <Button secondary title="Find" action={() => found(typed.trim())} />
              </View>
            </>
          : <>
              <Photos photos={photos} remove={(index) => setPhotos(photos.filter((_, i) => i !== index))} />
              {permission?.granted && photos.length < 3 && <Button secondary={!!photos.length} title={taking === "camera" ? "Taking…" : photos.length ? "Take another photo" : "Take photo"} action={() => void take()} />}
              {gallery}
              {!!photos.length && <Button title={photos.length === 1 ? "Read this photo" : `Read all ${photos.length} photos`} action={() => onPhotos(photos)} />}
            </>}
        {/* The keyboard handling above replaces any bottom padding. */}
        <View style={{ height: 22 }} />
      </KeyboardAvoidingView>
    </Modal>
  );
}
