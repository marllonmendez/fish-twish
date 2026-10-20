export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const localHour = () => new Date().toLocaleTimeString("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false
});