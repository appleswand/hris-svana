import {endpoint,list} from './client'
import {radar} from '../mocks/phase3'
export const getCompliance=()=>endpoint('/compliance/items',()=>list(structuredClone(radar)))
