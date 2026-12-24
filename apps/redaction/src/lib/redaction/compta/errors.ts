export class ComptaError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ComptaError';
    this.status = status;
  }
}

export class ComptaForbidden extends Error {
  constructor(message = 'Accès comptable refusé') {
    super(message);
    this.name = 'ComptaForbidden';
  }
}
