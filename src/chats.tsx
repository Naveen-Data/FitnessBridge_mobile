import React, { useContext, useState } from "react";
import { Pressable, View } from "react-native";
import type { SavedChat } from "./data";
import { Busy, Button, Card, dayName, Label, Link, row, Theme } from "./ui";

const FIRST = 5;

/** Earlier conversations with the coach, to open again or delete. */
export function Chats({ chats, open, remove }: { chats: SavedChat[]; open: (id: string) => void; remove: (id: string) => void }) {
  const c = useContext(Theme), busy = useContext(Busy);
  const [all, setAll] = useState(false);
  const [deleting, setDeleting] = useState("");
  return <Card title="Earlier chats">
    {(all ? chats : chats.slice(0, FIRST)).map((chat) => <View key={chat.id} style={{ gap: 10, borderTopWidth: 1, borderColor: c.border, paddingTop: 12 }}>
      <View style={{ ...row, justifyContent: "space-between", gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Open ${chat.title}`} disabled={busy} onPress={() => open(chat.id)} style={{ flex: 1, gap: 4 }}>
          <Label bold>{chat.title.length > 80 ? chat.title.slice(0, 80).trimEnd() + "…" : chat.title}</Label>
          <Label muted size={12}>{dayName(chat.date)} · {chat.questions} {chat.questions === 1 ? "question" : "questions"}</Label>
        </Pressable>
        <Link icon="Trash" title={`Delete ${chat.title}`} action={() => setDeleting(deleting === chat.id ? "" : chat.id)} />
      </View>
      {deleting === chat.id && <View style={{ ...row, flexWrap: "wrap" }}>
        <Label color={c.error}>Delete this chat?</Label>
        <Button title="Keep chat" secondary action={() => setDeleting("")} />
        <Button title="Confirm delete" action={() => remove(chat.id)} />
      </View>}
    </View>)}
    {chats.length > FIRST && <Link title={all ? "Show fewer" : `Show all ${chats.length}`} action={() => setAll(!all)} />}
  </Card>;
}
