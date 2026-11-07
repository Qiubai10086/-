import {registerPlugin} from '@capacitor/core';
import {createNativeApi as createApi} from './api.mjs';
export const createNativeApi=()=>createApi(registerPlugin('SchoolHttp'));
