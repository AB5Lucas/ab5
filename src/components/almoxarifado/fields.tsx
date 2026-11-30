import { type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function AlmField({ label, children, id }: { label: string; children: ReactNode; id?: string }) {
  return <div className="space-y-1"><Label className="block" htmlFor={id}>{label}</Label>{children}</div>;
}

export function AlmSelect({ id, value, onChange, options, placeholder = "Selecione" }: { id: string; value: string; onChange: (v: string) => void; options: readonly string[]; placeholder?: string }) {
  return <Select value={value} onValueChange={onChange}><SelectTrigger id={id}><SelectValue placeholder={placeholder} /></SelectTrigger><SelectContent>{options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent></Select>;
}