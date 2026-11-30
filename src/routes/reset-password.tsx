import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { clearMustChangePassword } from "@/lib/users.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginRequest } from "@/lib/login-request";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Redefinir senha | Programação Operacional" },
      { name: "description", content: "Defina uma nova senha de acesso ao sistema de programação operacional." },
      { property: "og:title", content: "Redefinir senha | Programação Operacional" },
      { property: "og:description", content: "Defina uma nova senha de acesso ao sistema." },
      { name: "robots", content: "noindex" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const clearMustChange = useServerFn(clearMustChangePassword);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = z.string().min(6, "A senha deve ter ao menos 6 caracteres").max(72).safeParse(password);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Confira a nova senha.");
      return;
    }
    setLoading(true);
    try {
      const { error } = await loginRequest(supabase.auth.updateUser({ password }));
      if (error) throw error;
      await loginRequest(clearMustChange());
      await loginRequest(supabase.auth.refreshSession());
      toast.success("Senha atualizada com sucesso.");
      await navigate({ to: "/dashboard", replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível concluir. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-secondary px-4">
      <form onSubmit={handleSubmit} className="panel w-full max-w-md space-y-4 p-6">
        <h1 className="font-display text-xl font-semibold uppercase tracking-wide">Redefinir senha</h1>
        <div className="space-y-2">
          <Label htmlFor="new-password">Nova senha</Label>
          <Input id="new-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </div>
        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? "Salvando..." : "Salvar nova senha"}
        </Button>
      </form>
    </div>
  );
}
