import "server-only";
import { prisma } from "@/lib/db/cliente";
import { conActor } from "@/lib/db/transaccion";
import type { FuenteConcesiones } from "../publico/concesiones";
import { crearServicioConcesiones } from "./index";

/**
 * El registro de concesiones de la app (30/11/2026): lecturas con el cliente
 * global y escrituras con `conActor()`. Lo usan /admin/concesiones y la
 * búsqueda del simulador de la renovación (SIMULADOR_RENOVACION=base).
 */
export const concesiones = crearServicioConcesiones({ leer: prisma, escribir: conActor });

/** La fuente del simulador que busca en nuestra base. */
export const FUENTE_BASE: FuenteConcesiones = {
  prueba: false,
  buscar: (por, valor, ip) => concesiones.buscarPublica(por, valor, ip),
};

export * from "./index";
