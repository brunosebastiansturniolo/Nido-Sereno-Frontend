export interface ComplexRequest {
  nombre: string;
  ubicacion: string;
  descripcion?: string;
  latitud: number | null;
  longitud: number | null;
}

export interface ComplexResponse {
  id: number;
  nombre: string;
  ubicacion: string;
  descripcion: string;
  latitud: number | null;
  longitud: number | null;
}
