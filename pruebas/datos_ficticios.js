// Fondo inventado para probar la app sin datos reales. Fechas relativas a hoy.
const f = n => { const d = new Date(Date.now() + n * 86400000); return d.toLocaleDateString('sv-SE'); }, mes = f(0).slice(0, 7);
const mesMas = (p, n) => { const i = +p.slice(0, 4) * 12 + (+p.slice(5, 7) - 1) + n; return Math.floor(i / 12) + '-' + String(i % 12 + 1).padStart(2, '0'); };
const M = []; let n = 0;
const mov = (fecha, tipo, quien, valor, o = {}) => { n++; M.push(['M' + String(n).padStart(4, '0'), fecha, tipo, quien, valor, o.prestamo || '', o.periodo || '', o.concepto || '', o.ref || 'R' + n, '', 'PRUEBA', o.estado || 'VERIFICADO', '', o.evento || '', '', 'EFECTIVO', '', 'PRUEBA', fecha]); };
for (let i = 5; i >= 1; i--) { const p = mesMas(mes, -i); [['ANA', 2], ['BETO', 1], ['CARO', 3]].forEach(([q, c]) => mov(p + '-05', 'AHORRO', q, c * 50000, {periodo: p})); }
mov(mesMas(mes, -4) + '-10', 'DESEMBOLSO PRÉSTAMO', 'BETO', 300000, {prestamo: 1});
mov(mesMas(mes, -3) + '-10', 'CUOTA PRÉSTAMO', 'BETO', 106000, {prestamo: 1});
module.exports = {hojas: {
  CONFIG: [['NOMBRE_FONDO', 'Fondo de prueba', ''], ['FECHA_INICIO', mesMas(mes, -5) + '-01', ''], ['MESES_EXENTOS', '', ''], ['TASA_INTERES_MENSUAL', 0.02, ''], ['MULTAS_AUTO_DESDE', '2999-01', ''], ['CUENTA_BANCO', 'Banco de prueba', ''], ['CUENTA_NUMERO', '123456789', ''], ['CUENTA_LLAVE', '@PRUEBA123', ''], ['CUENTA_TITULAR', 'Ana Prueba Ejemplo', '']],
  CUPO_VALOR: [[mesMas(mes, -5), 50000, 0, '']],
  ASOCIADOS: [['ANA', 'ANA PRUEBA EJEMPLO', 2, mesMas(mes, -5) + '-01', '', 'ACTIVO', 'TESORERO', '', '', '3000000001', '', '', 'NO', 'Sin PIN', ''], ['BETO', 'BETO PRUEBA EJEMPLO', 1, mesMas(mes, -5) + '-01', '', 'ACTIVO', '', '', '', '3000000002', '', '', 'NO', 'Sin PIN', ''], ['CARO', 'CARO PRUEBA EJEMPLO', 3, mesMas(mes, -5) + '-01', '', 'ACTIVO', 'REVISOR FISCAL', '', '', '3000000003', '', '', 'NO', 'Sin PIN', '']],
  MOVIMIENTOS: M, PRESTAMOS: [[1, 'BETO', mesMas(mes, -4) + '-10', 300000, 0.02, 'CAPITAL + INTERESES', 3, '', '', '', '']],
  PLAN_CUOTAS: [[1, 1, mesMas(mes, -3) + '-10', 100000, 6000], [1, 2, mesMas(mes, -2) + '-10', 100000, 4000], [1, 3, mesMas(mes, -1) + '-10', 100000, 2000]], BANCO: [], CONCILIACION: []
}};
