import { Alert, AlertTitle, Button, Stack } from "@mui/material";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Se uma tela quebrar (por exemplo, a API em produção mais antiga que o front),
 * mostra o erro no lugar da tela em vez de apagar o app inteiro. O menu
 * continua funcionando; trocar de tela tenta de novo (`key` = endereço).
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Tela quebrou:", error, info.componentStack);
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <Alert severity="error">
        <AlertTitle>Esta tela não conseguiu abrir</AlertTitle>
        <Stack spacing={1.5}>
          <span>
            Erro: {this.state.error.message}. Se acabou de publicar o front, confira se a API também foi publicada com a mesma versão.
          </span>
          <span>
            <Button size="small" variant="outlined" color="inherit" onClick={() => window.location.reload()}>
              Recarregar
            </Button>
          </span>
        </Stack>
      </Alert>
    );
  }
}
