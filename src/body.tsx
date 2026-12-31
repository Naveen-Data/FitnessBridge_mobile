import React, { useContext, useEffect, useState } from "react";
import { View } from "react-native";
import { Advice, BodyScan, localDate, request, Server, zone } from "./data";
import { Fold, Said } from "./plan";
import { Scanner } from "./scan";
import { numeric } from "./logs";
import { Button, Card, confirm, Fail, Field, fmt, Label, Link, row, Segmented, Tap, Theme, Waiting } from "./ui";

const main = [["weight", "Weight (kg)"], ["muscle", "Muscle, SMM (kg)"], ["fatPercent", "Body fat (%)"]] as const;
const more = [
  ["fatMass", "Fat mass (kg)"], ["visceralFat", "Visceral fat level"], ["waistHip", "Waist-hip ratio"], ["score", "InBody score"],
  ["restingEnergy", "Resting energy (kcal)"], ["water", "Body water (L)"], ["protein", "Body protein (kg)"], ["mineral", "Minerals (kg)"],
  ["leftArm", "Left arm (kg)"], ["rightArm", "Right arm (kg)"], ["trunk", "Trunk (kg)"], ["leftLeg", "Left leg (kg)"], ["rightLeg", "Right leg (kg)"],
] as const;
type Key = (typeof main)[number][0];
type Past = Pick<BodyScan, "date" | "values">;
type Draft = { date: string; values: Record<string, string>; earlier: Past[]; warnings: string[]; /** The day of a saved scan being corrected. */ was?: string };

const short = (date: string) => new Date(date + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", ...(date.slice(0, 4) === localDate().slice(0, 4) ? {} : { year: "2-digit" }) });
const typed = (values: BodyScan["values"]) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value)]));

/** One measurement over the last scans. Close values, so each is a dot on its own scale, not a bar from zero. */
function Dots({ scans, field, picked, pick }: { scans: BodyScan[]; field: Key; picked: string; pick: (date: string) => void }) {
  const c = useContext(Theme);
  const shown = scans.filter((scan) => scan.values[field] != null).slice(0, 6).reverse();
  const all = shown.map((scan) => scan.values[field]!), low = Math.min(...all), span = Math.max(...all) - low;
  return <View style={{ flexDirection: "row", gap: 2 }}>
    {shown.map((scan) => {
      const value = scan.values[field]!, chosen = scan.date === picked;
      return <Tap key={scan.date} accessibilityRole="button" accessibilityLabel={`${short(scan.date)}, ${fmt(value)}`} accessibilityState={{ selected: chosen }} onPress={() => pick(scan.date)}
        style={{ flex: 1, alignItems: "center", gap: 4, paddingVertical: 8, borderRadius: 10, backgroundColor: chosen ? c.soft : "transparent" }}>
        <Label size={13} bold={chosen} line>{fmt(value)}</Label>
        <View style={{ height: 56, width: 10 }}><View style={{ position: "absolute", bottom: span ? (46 * (value - low)) / span : 23, width: 10, height: 10, borderRadius: 5, backgroundColor: c.hue.weight }} /></View>
        <Label size={12} muted line>{short(scan.date)}</Label>
      </Tap>;
    })}
  </View>;
}

function Rows({ rows }: { rows: BodyScan["rows"] }) {
  return <>{rows.map((item) => <View key={item.key} accessible style={{ ...row, justifyContent: "space-between" }}>
    <View style={{ flex: 1 }}><Label size={14}>{item.label}</Label></View>
    <View style={{ alignItems: "flex-end" }}>
      <Label size={14} bold>{item.value}</Label>
      {!!item.change && <Label size={12} muted>{item.change === "same" ? "Same as" : item.change.replace("-", "−") + " since"} {short(item.since!)}</Label>}
    </View>
  </View>)}</>;
}

/** Body composition sheets, such as InBody's: photographed, checked, kept on the server and compared by the coach. */
export function BodyScans({ server, toTop, photos, taken }: { server: Server; /** Handed over from the Coach, read at once. */ photos?: string[]; taken: () => void; /** The card changes height when the form opens or closes. */ toTop: () => void }) {
  const c = useContext(Theme), fail = useContext(Fail);
  const [scans, setScans] = useState<BodyScan[] | null>(null);
  const [picked, setPicked] = useState("");
  const [field, setField] = useState<Key>("weight");
  const [camera, setCamera] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [all, setAll] = useState(false);
  const [working, setWorking] = useState("");
  const [said, setSaid] = useState<{ of: string; review: Advice | null; notice: string | null } | null>(null);

  // The coach's words belong to the newest scan and everything before it.
  const latest = scans?.[0]?.date, of = JSON.stringify(scans?.map((scan) => [scan.date, scan.values]));
  useEffect(() => {
    if (!latest) return;
    let current = true;
    request<{ review: Advice | null; notice: string | null }>(server, `body/${latest}/review?timeZone=${encodeURIComponent(zone())}&create=true`)
      .then((found) => { if (current) setSaid({ of, ...found }); }, () => { if (current) setSaid({ of, review: null, notice: "Could not reach the coach." }); });
    return () => { current = false; };
  }, [server, latest, of]);

  async function run(text: string, work: () => Promise<void>) {
    if (working) return;
    setWorking(text);
    try { await work(); } catch (e) { fail(e instanceof Error ? e.message : "That did not work. Try again."); } finally { setWorking(""); }
  }
  const show = (next: Draft | null) => { setDraft(next); toTop(); };
  const keep = (found: BodyScan[], date = "") => { setScans(found); setPicked(date); show(null); };
  const read = (photos: string[]) => {
    setCamera(false);
    void run("Reading your sheet…", async () => {
      const found = await request<{ date: string | null; values: BodyScan["values"]; earlier: Past[]; warnings: string[] }>(server, "body/read", { photos });
      setAll(false);
      show({ ...found, date: found.date ?? "", values: typed(found.values) });
    });
  };
  useEffect(() => {
    request<BodyScan[]>(server, "body").then((found) => {
      setScans(found);
      if (photos) { taken(); read(photos); }
    }, () => { if (photos) fail("Could not open your body scans. Try again."); });
  }, [server]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = () => {
    const { date, earlier, was } = draft!;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > localDate()) throw new Error("Enter the test date as YYYY-MM-DD, not in the future.");
    if (!draft!.values.weight?.trim()) throw new Error("Enter the weight from the sheet.");
    const values = Object.fromEntries(Object.entries(draft!.values).filter(([, value]) => value.trim()).map(([key, value]) => [key, numeric(value)]));
    void run("Saving…", async () => {
      let found = await request<BodyScan[]>(server, "body", { date, values, earlier: earlier.filter((scan) => scan.date < date) });
      if (was && was !== date) found = await request<BodyScan[]>(server, "body/" + was, {}, "DELETE"); // moved to another day
      keep(found, date);
    });
  };
  const remove = (date: string) => confirm("Delete this scan?", "Delete", () => void run("Deleting…", async () => keep(await request<BodyScan[]>(server, "body/" + date, {}, "DELETE"))));

  if (!scans) return null;
  if (draft) {
    const input = ([key, title]: readonly [string, string]) => <View key={key} style={{ flex: 1 }}><Field title={title} number value={draft.values[key] ?? ""} set={(value) => setDraft({ ...draft, values: { ...draft.values, [key]: value } })} /></View>;
    // Rows of two; wrapping fields leaves gaps between the lines.
    const inputs = (keys: readonly (readonly [string, string])[]) => keys.map((_, at) => at % 2 ? null : <View key={at} style={row}>{keys.slice(at, at + 2).map(input)}</View>);
    const known = !draft.was && scans.some((scan) => scan.date === draft.date), added = draft.earlier.filter((past) => !scans.some((scan) => scan.date === past.date));
    return <Card title={draft.was ? "Correct this scan" : "Check your scan"} wide>
      {!draft.was && <Label muted>Compare these with the sheet before saving.</Label>}
      {draft.warnings.map((warning) => <Label key={warning} size={14} color={c.error}>{warning}</Label>)}
      <Field title="Test date (YYYY-MM-DD)" value={draft.date} set={(date) => setDraft({ ...draft, date })} />
      {inputs(main)}
      {all ? inputs(more) : <Link title="Show all figures" action={() => setAll(true)} />}
      {!!added.length && <View style={{ gap: 4 }}>
        <Label bold size={14}>Earlier results on the sheet, saved too</Label>
        {added.map(({ date, values }) => <Label key={date} muted size={13}>{short(date)}: {fmt(values.weight)} kg{values.muscle != null && `, muscle ${fmt(values.muscle)} kg`}{values.fatPercent != null && `, fat ${fmt(values.fatPercent)}%`}</Label>)}
      </View>}
      {known && <Label muted size={13}>This replaces the scan you have from this day.</Label>}
      {working ? <Waiting text={working} /> : <>
        <Button title="Save scan" action={save} />
        <Button secondary title="Cancel" action={() => show(null)} />
        {draft.was && <Link title="Delete this scan" action={() => remove(draft.was!)} />}
      </>}
    </Card>;
  }
  const scan = scans.find((item) => item.date === picked) ?? scans[0];
  const isMain = (key: string) => main.some(([name]) => name === key);
  const rest = scan?.rows.filter((item) => !isMain(item.key)) ?? [];
  return <Card title="Body scans" wide>
    {scan ? <>
      {scans.length > 1 && <>
        <Segmented value={field} set={setField} options={[["weight", "Weight"], ["muscle", "Muscle"], ["fatPercent", "Body fat"]]} />
        <Dots scans={scans} field={field} picked={scan.date} pick={setPicked} />
      </>}
      <View style={{ ...row, justifyContent: "space-between" }}><Label bold>{short(scan.date)}</Label><Link title="Edit" action={() => { if (working) return; setAll(true); show({ date: scan.date, values: typed(scan.values), earlier: [], warnings: [], was: scan.date }); }} /></View>
      <Rows rows={scan.rows.filter((item) => isMain(item.key))} />
      {!!rest.length && <Fold title="More" text={`${rest.length} other figures`}><Rows rows={rest} /></Fold>}
      {scan.date === latest && <View style={{ gap: 6, borderTopWidth: 1, borderColor: c.border, paddingTop: 12 }}>
        <Label bold size={14} color={c.accent}>Your coach on this scan</Label>
        {said?.of !== of ? <Waiting text="Comparing your scans…" /> : said.review ? <Said part={said.review} /> : <Label muted size={14}>{said.notice ?? "No review yet."}</Label>}
      </View>}
    </> : <Label muted>Photograph an InBody sheet to save its results. Each new one is compared with the ones before.</Label>}
    {working ? <Waiting text={working} /> : <Button secondary={!!scan} title={scan ? "Add a new scan" : "Photograph a sheet"} action={() => setCamera(true)} />}
    {camera && <Scanner mode="label" title="Photograph the sheet" hint="Fit the whole sheet in the frame, flat and in good light." onCode={() => undefined} onPhotos={read} taken={[]} close={() => setCamera(false)} />}
  </Card>;
}
