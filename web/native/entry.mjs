import {registerPlugin} from '@capacitor/core';
import {createNativeApi as createApi} from './api.mjs';
import {createSecureAccountBook,createRememberedApi} from './vault.mjs';
const accountBook=createSecureAccountBook(registerPlugin('SecureVault'));
export const createNativeAccountBook=()=>accountBook;
export const createNativeApi=()=>createRememberedApi(createApi(registerPlugin('SchoolHttp')),accountBook);
