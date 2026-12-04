export function playerClassLabel(className: string, specialization?: string, subSpec?: string, inferredSpecialization = false): string {
  if (!specialization) return className;
  return `${specialization.toUpperCase()}${subSpec && !inferredSpecialization ? ` (${subSpec.toUpperCase()})` : ""} ${className}${inferredSpecialization ? " (inferred; talent data missing)" : ""}`;
}
