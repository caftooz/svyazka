package app.svyazka.mobile;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

public final class UpdateProvider extends ContentProvider {
    @Override public boolean onCreate(){return true;}
    @Override public String getType(Uri uri){return "application/vnd.android.package-archive";}
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
        if(!Updates.uri(getContext()).equals(uri)||!"r".equals(mode))throw new FileNotFoundException();
        return ParcelFileDescriptor.open(Updates.target(getContext()),ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri uri,String[] fields,String filter,String[] args,String order){
        if(!Updates.uri(getContext()).equals(uri))return null;
        if(fields==null)fields=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
        MatrixCursor cursor=new MatrixCursor(fields);
        MatrixCursor.RowBuilder row=cursor.newRow();
        for(String f:fields){
            if(OpenableColumns.DISPLAY_NAME.equals(f))row.add("Svyazka.apk");
            else if(OpenableColumns.SIZE.equals(f))row.add(Updates.target(getContext()).length());
            else row.add(null);
        }
        return cursor;
    }
    @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    @Override public int delete(Uri u,String f,String[] a){throw new UnsupportedOperationException();}
    @Override public int update(Uri u,ContentValues v,String f,String[] a){throw new UnsupportedOperationException();}
}
