import { ArchiveRestore, HardDriveDownload, Laptop } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createBackup, formatBytes, restoreBackup } from "@/lib/backup";
import { downloadFile } from "@/lib/utils";

/**
 * Demo mode keeps all work in this browser only. One file carries it to another
 * computer: download here, load there (it merges, nothing gets deleted).
 */
export function BackupCard() {
  const [busy, setBusy] = useState<"save" | "load" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const save = async () => {
    setBusy("save");
    try {
      const { blob, summary } = await createBackup();
      const name = `creator-zaloha-${new Date().toISOString().slice(0, 10)}.pwbackup`;
      if (await downloadFile(name, blob))
        toast.success(`Záloha stažena (${formatBytes(summary.bytes)})`, { description: `${summary.content} obsahů · ${summary.videos} videí · ${summary.media} médií` });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const load = async (file: File) => {
    setBusy("load");
    try {
      const s = await restoreBackup(file);
      toast.success("Záloha načtena", { description: `${s.content} obsahů · ${s.videos} videí · ${s.media} médií. Stránka se znovu načte.` });
      setTimeout(() => location.reload(), 1200);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(null);
    }
  };

  return (
    <section className="card p-5">
      <div className="mb-3 flex items-start gap-3">
        <span className="grid size-9 place-items-center rounded-xl bg-brand/10 text-brand">
          <Laptop className="size-4" />
        </span>
        <div>
          <h2 className="font-semibold">Záloha a přenos na jiný počítač</h2>
          <p className="text-sm text-muted">Všechno, co tu vytvoříte, je uložené jen v tomto prohlížeči. Stáhněte si zálohu a na druhém počítači ji načtěte.</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={save} loading={busy === "save"} disabled={busy !== null}>
          <HardDriveDownload /> Stáhnout zálohu
        </Button>
        <Button variant="outline" onClick={() => fileRef.current?.click()} loading={busy === "load"} disabled={busy !== null}>
          <ArchiveRestore /> Načíst zálohu
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".pwbackup"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void load(f);
          }}
        />
      </div>
      <p className="mt-3 text-xs text-subtle">
        Záloha obsahuje scénáře, videa, carousely, trendy, značku i nahraná média (hlasy, klipy, obrázky). Načtení nic nesmaže, jen doplní, co tu chybí; u stejné položky zůstane novější verze. API klíče ani hesla v záloze nejsou.
      </p>
    </section>
  );
}
