# Sistema de diseño Sala Group

Lenguaje visual único del ERP. Sale de Sala Group Finanzas y se aplica a todos los módulos.
Los valores se definen una sola vez (`src/shell/sistema.css`, tokens de `shell.css` y `app.css`);
ningún módulo declara colores ni tipografías propias.

## Valores

| Uso | Valor |
|---|---|
| Títulos y cifras | Plus Jakarta Sans 700–800 |
| Texto | Inter 400–600, 15 px de base |
| Menú y cifras principales | Marino `#0B1F3A` |
| Botón principal y enlaces | Azul `#1F5FBF` |
| Selección y foco | Celeste `#4FB3E8` |
| Al día / pagado | Verde `#148A55` |
| Atención / a confirmar | Ámbar `#B37D00` |
| Vencido / crítico | Rojo `#CC3232` |
| Fondo de página | `#EEF2F7` |
| Tarjetas | Blanco, borde `#DDE4EE`, radio 14 px |

Las tipografías y los logos se sirven desde el mismo sitio (`/fuentes`, `/logos`): la política de
seguridad del sitio no admite recursos externos. Inter y Plus Jakarta Sans tienen licencia SIL Open Font.

## Navegación

- **Empresa**: un único selector en la barra superior (Grupo, Shell, YPF, Alvemem, Tolosa, Olmos).
  Vale para todos los módulos y se mantiene al cambiar de pantalla.
- **Módulos**: menú lateral con submenús. Las pestañas que repetían el submenú solo se muestran
  cuando el submenú lateral no está (menú achicado o pantalla angosta).
- **Alta de datos**: botón «Nueva operación» de la barra superior.

## Etapa 1 (diciembre 2026)

- Tipografías Inter y Plus Jakarta Sans en lugar de Lato.
- Paleta unificada: se reemplazaron los colores anteriores en los tres archivos de estilos.
- Menú lateral y barra superior con el aspecto de Sala Group Finanzas.
- Selector de empresa con logos en la barra superior; se quitaron las siete franjas
  «Unidad de negocio» repetidas en cada módulo.
- Pestañas duplicadas ocultas con el menú desplegado.
- Sin cambios en datos, cálculos, permisos ni funciones del servidor.
