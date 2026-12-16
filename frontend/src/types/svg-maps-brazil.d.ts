declare module '@svg-maps/brazil' {
  export interface BrazilLocation {
    name: string;
    id: string;
    path: string;
  }
  export interface BrazilMap {
    label: string;
    viewBox: string;
    locations: BrazilLocation[];
  }
  const brazilMap: BrazilMap;
  export default brazilMap;
}
