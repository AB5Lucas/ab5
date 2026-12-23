import { describe, expect, it } from "vitest";
import { cidDescription, formatCid, matchCollaborator, validateMedicalDate, fileRegistration, type CollabLite } from "./medical-leaves";
const person = (id: string, name: string, status = "active"): CollabLite => ({id,full_name:name,social_name:null,registration_number:id,status});
describe("data da pasta", () => {
  it("corrige 2024 para 2026 pelo arquivo conferido", () => expect(validateMedicalDate("2024-11-30","Leonardo Bento - 30.11.jpeg","2026-11")).toBe("2026-11-30"));
  it("prefere DD.MM à data da IA", () => expect(validateMedicalDate("2026-11-24","Genivaldo Nicácio 26.11.jpeg","2026-11")).toBe("2026-11-26"));
  it("dezembro na pasta de janeiro é do ano anterior", () => expect(validateMedicalDate("2024-12-31","Nome 31.12.jpeg","2027-01")).toBe("2026-12-31"));
  it("sem DD.MM corrige o ano lido", () => expect(validateMedicalDate("2020-11-26","WhatsApp Image.jpeg","2026-11")).toBe("2026-11-26"));
  it("não confunde horário do WhatsApp com data", () => expect(validateMedicalDate("2026-12-02","WhatsApp Image 2026-12-02 at 13.55.30.jpeg","2026-12")).toBe("2026-12-02"));
  it("aceita primeiro dia do mês anterior", () => expect(validateMedicalDate("2026-10-01","scan.jpeg","2026-11")).toBe("2026-10-01"));
  it("aceita último dia do mês seguinte", () => expect(validateMedicalDate("2026-12-31","scan.jpeg","2026-11")).toBe("2026-12-31"));
  it("rejeita fora do intervalo", () => expect(() => validateMedicalDate("2024-09-30","scan.jpeg","2026-11")).toThrow("data fora do mês da pasta"));
  it("rejeita dia inexistente", () => expect(() => validateMedicalDate("2026-11-30","Nome 31.11.jpeg","2026-11")).toThrow());
});
describe("CID", () => {
  it("código exato vence IA e categoria", () => expect(cidDescription("M545",new Map([["M545","Dor lombar baixa"],["M54","Dorsalgia"]]),"Outra")).toBe("Dor lombar baixa"));
  it("IA vence categoria genérica", () => expect(cidDescription("J342",new Map([["J34","Outros transtornos do nariz"]]),"Desvio do septo nasal")).toBe("Desvio do septo nasal"));
  it("preserva Menisco discóide", () => expect(cidDescription("M23.0",new Map([["M23","Transtornos internos dos joelhos"]]),"Menisco discóide")).toBe("Menisco discóide"));
  it("categoria é último recurso para Z76.3", () => expect(cidDescription("Z76.3",new Map([["Z76","Pessoas em contato com serviços de saúde"]]),"")).toBe("Pessoas em contato com serviços de saúde"));
  it("junta vários diagnósticos", () => expect(cidDescription("R11, K29",new Map([["R11","Náusea e vômitos"],["K29","Gastrite e duodenite"]]))).toBe("Náusea e vômitos / Gastrite e duodenite"));
  it("normaliza ponto", () => expect(formatCid("M545, K081")).toBe("M54.5, K08.1"));
  it("sem diagnóstico vira SEM CID", () => expect(formatCid(null)).toBe("SEM CID"));
});
describe("casamento", () => {
  const list = [person("1374","Vitoria de Melo Brasilino"),person("20","Reginaldo Escavassani")];
  it("tolera Escavasani", () => expect(matchCollaborator("REGINALDO ESCAVASANI",list).match?.id).toBe("20"));
  it("tolera Mello e Brasiliano", () => expect(matchCollaborator("Vitoria de Mello Brasiliano",list).match?.id).toBe("1374"));
  it("nome do arquivo vence IA errada", () => expect(matchCollaborator("Reginaldo Estanislau",list,null,"Reginaldo Escavassani 02.12.jpeg").match?.id).toBe("20"));
  it("matrícula vence nomes", () => expect(matchCollaborator("Reginaldo Escavassani",list,fileRegistration("001374 Nome 02.12.jpeg")).match?.id).toBe("1374"));
  it("WhatsApp usa nome da IA", () => expect(matchCollaborator("Vitoria de Mello Brasiliano",list,null,"WhatsApp Image 2026-12-02 at 13.55.30.jpeg").match?.id).toBe("1374"));
  it("ativo vence inativo", () => expect(matchCollaborator("Reginaldo Escavasani",[...list,person("21","Reginaldo Escavasani","inactive")]).match?.id).toBe("20"));
  it("menor distância desempata ativos", () => expect(matchCollaborator("Reginaldo Escavasani",[...list,person("21","Reginaldo Escavasani")]).match?.id).toBe("21"));
  it("empate mostra candidatos", () => expect(matchCollaborator("Reginaldo Escavasani",[...list,person("21","Reginaldo Escavassani")]).reason).toContain("21"));
  it("exige demais palavras contidas", () => expect(matchCollaborator("Reginaldo Silva Escavassani",list).match).toBeNull());
  // Empate entre quem tem o nome inteiro e quem só contém o nome (José Souza × José Pereira Souza)
  const joses = [person("10","José Souza"),person("11","José Pereira Souza")];
  it("nome inteiro do atestado vence quem só contém o nome", () => expect(matchCollaborator("Jose Souza",joses).match?.id).toBe("10"));
  it("dois que só contêm o nome continuam ambíguos", () => expect(matchCollaborator("Jose Souza",[person("11","José Pereira Souza"),person("12","José Carlos Souza")]).reason).toContain("nome ambíguo"));
  it("nome curto do arquivo sozinho não desempata", () => expect(matchCollaborator("José P. Souza",joses,null,"Jose Souza 16.11.pdf").reason).toContain("nome ambíguo"));
  it("arquivo e atestado com o mesmo nome inteiro desempatam", () => expect(matchCollaborator("José Souza",joses,null,"Jose Souza 16.11.pdf").match?.id).toBe("10"));
  it("ativo continua vencendo o inativo de nome inteiro", () => expect(matchCollaborator("Jose Souza",[person("10","José Souza","inactive"),person("11","José Pereira Souza")]).match?.id).toBe("11"));
  it("nome social inteiro também desempata", () => expect(matchCollaborator("Jô Souza",[{ ...person("10","José Souza"), social_name: "Jô Souza" },person("13","Jô Pereira Souza")]).match?.id).toBe("10"));
});
