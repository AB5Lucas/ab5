import { useEffect, useState } from "react";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { z } from "zod";
import { toast } from "sonner";
import ab5Logo from "@/assets/ab5-logo.png.asset.json";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { loginRequest } from "@/lib/login-request";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Acesso ao Sistema | Programação Operacional" },
      {
        name: "description",
        content:
          "Entre no sistema de programação operacional para gerenciar colaboradores, obras, equipes e transporte.",
      },
      { property: "og:title", content: "Acesso ao Sistema | Programação Operacional" },
      {
        property: "og:description",
        content: "Login do sistema integrado de programação operacional de obras e equipes.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

const emailSchema = z.string().trim().email("E-mail inválido").max(255);
const passwordSchema = z.string().min(6, "A senha deve ter ao menos 6 caracteres").max(72);

function AuthPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [signInError, setSignInError] = useState("");

  // Já logado (ex.: recarregou a página): vai direto para o sistema.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/dashboard", replace: true });
    }).catch(() => { /* A entrada manual permanece disponível se a sessão salva falhar. */ });
  }, [navigate]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setSignInError("");
    const parsed = z.object({ email: emailSchema, password: passwordSchema }).safeParse({ email, password });
    if (!parsed.success) {
      setSignInError(parsed.error.issues[0]?.message ?? "Confira o e-mail e a senha.");
      return;
    }
    setLoading(true);
    try {
      const { data: signed, error } = await loginRequest(supabase.auth.signInWithPassword({ email: parsed.data.email.toLowerCase(), password: password.trim() }));
      if (error) throw error;
      if (!signed.session) throw new Error("A entrada não foi concluída. Tente novamente.");
      if (signed.user?.app_metadata?.["must_change_password"]) {
        toast.info("Sua senha foi resetada. Defina uma nova senha.");
        await navigate({ to: "/reset-password" });
        return;
      }
      await navigate({ to: "/dashboard", replace: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Confira sua conexão e tente novamente.";
      setSignInError(/invalid login credentials/i.test(message) ? "E-mail ou senha incorretos. Confira os dados ou use Esqueci minha senha." : "Não foi possível entrar: " + message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    const parsed = z
      .object({ email: emailSchema, password: passwordSchema, fullName: z.string().trim().min(3, "Informe o nome completo").max(120) })
      .safeParse({ email, password, fullName });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Confira os dados do cadastro.");
      return;
    }
    setLoading(true);
    try {
    const { data, error } = await loginRequest(supabase.auth.signUp({
      email: parsed.data.email,
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: { full_name: parsed.data.fullName },
      },
    }));
    if (error) {
      toast.error("Não foi possível cadastrar: " + error.message);
      return;
    }
    if (data.session) {
      navigate({ to: "/dashboard" });
      return;
    }
    toast.success("Cadastro criado. Confirme o e-mail para acessar o sistema.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível cadastrar. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  async function handleReset() {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      toast.error("Informe um e-mail válido para recuperar a senha");
      return;
    }
    try {
    const { error } = await loginRequest(supabase.auth.resetPasswordForEmail(parsed.data, {
      redirectTo: `${window.location.origin}/reset-password`,
    }));
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Enviamos um link de recuperação para o seu e-mail.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar o link. Tente novamente.");
    }
  }


  return (
    <div className="flex min-h-screen items-center justify-center bg-secondary px-4 py-10">
      <div className="panel w-full max-w-md p-6">
        <div className="mb-6 flex items-center gap-3">
          <img src={ab5Logo.url} alt="AB5" className="h-10 w-10 object-contain" />
          <div>
            <h1 className="font-display text-xl font-semibold uppercase tracking-wide">
              AB5 Hub
            </h1>
            <p className="text-xs text-muted-foreground">Acesso restrito à equipe</p>
          </div>
        </div>

        <Tabs defaultValue="signin">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="signin">Entrar</TabsTrigger>
            <TabsTrigger value="signup">Criar conta</TabsTrigger>
          </TabsList>

          <TabsContent value="signin">
            <form onSubmit={handleSignIn} className="space-y-4 pt-4">
              <div className="space-y-2">
                <Label htmlFor="email">E-mail</Label>
                <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Senha</Label>
                <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Entrando..." : "Entrar"}
              </Button>
              {signInError && <p role="alert" className="text-sm text-destructive">{signInError}</p>}
              <button type="button" onClick={handleReset} className="w-full text-xs text-muted-foreground underline">
                Esqueci minha senha
              </button>
            </form>
          </TabsContent>

          <TabsContent value="signup">
            <form onSubmit={handleSignUp} className="space-y-4 pt-4">
              <div className="space-y-2">
                <Label htmlFor="name">Nome completo</Label>
                <Input id="name" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email-up">E-mail</Label>
                <Input id="email-up" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password-up">Senha</Label>
                <Input id="password-up" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Cadastrando..." : "Criar conta"}
              </Button>
              <p className="text-xs text-muted-foreground">
                O primeiro usuário cadastrado recebe o perfil Administrador. Os demais entram como
                Consulta até que um administrador altere o perfil.
              </p>
            </form>
          </TabsContent>
        </Tabs>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          <Link to="/">Voltar à página inicial</Link>
        </p>
      </div>
    </div>
  );
}
