import type {Entity, Kind, Policy, Result} from '../index.js'

export type ContextKind = Kind | 'Organization'
export type ContextPolicy = Omit<Policy, 'block'> & {block?: ContextKind[]}
export type ContextEntity = Omit<Entity, 'type'> & {type: ContextKind}
export type ContextResult = {
  entities: ContextEntity[]
  counts: Partial<Record<ContextKind, number>>
} & (Pick<Extract<Result,{decision:'blocked'}>, 'decision' | 'text'> |
     Pick<Exclude<Result,{decision:'blocked'}>, 'decision' | 'text'>)
export declare function redactHybrid(input: string, policy?: ContextPolicy): ContextResult
