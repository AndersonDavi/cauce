// GeoJSON mínimo (RFC 7946), en EPSG:4326, para no depender de @types/geojson.

export type Posicion = [lon: number, lat: number];

export interface Punto {
  type: "Point";
  coordinates: Posicion;
}

export interface Linea {
  type: "LineString";
  coordinates: Posicion[];
}

export interface Poligono {
  type: "Polygon";
  coordinates: Posicion[][];
}

export interface MultiPoligono {
  type: "MultiPolygon";
  coordinates: Posicion[][][];
}

export type Geometria = Punto | Linea | Poligono | MultiPoligono;

export interface Feature<G extends Geometria, P> {
  type: "Feature";
  id?: string;
  geometry: G;
  properties: P;
}

export interface FeatureCollection<G extends Geometria, P> {
  type: "FeatureCollection";
  features: Feature<G, P>[];
}
