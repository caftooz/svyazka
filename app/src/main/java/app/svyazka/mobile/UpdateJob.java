package app.svyazka.mobile;

import android.app.job.*;
import android.content.*;
import android.os.*;
import java.util.concurrent.TimeUnit;

/** Android can defer periodic jobs while offline, in Doze or under battery restrictions. */
public final class UpdateJob extends JobService {
    private static final int ID=43012;
    private Thread worker;
    static void schedule(Context context,boolean enabled){
        JobScheduler scheduler=context.getSystemService(JobScheduler.class);
        if(!enabled){scheduler.cancel(ID);return;}
        if(scheduler.getPendingJob(ID)!=null)return;
        JobInfo info=new JobInfo.Builder(ID,new ComponentName(context,UpdateJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPeriodic(TimeUnit.DAYS.toMillis(1),TimeUnit.MINUTES.toMillis(30))
            .setPersisted(true).build();
        scheduler.schedule(info);
    }
    @Override public boolean onStartJob(JobParameters params){
        worker=new Thread(()->{
            boolean retry=false;
            try{Updates.check(getApplicationContext(),false);}
            catch(Exception e){retry=true;}
            boolean again=retry;
            Thread current=Thread.currentThread();
            new Handler(Looper.getMainLooper()).post(()->{
                if(worker==current){worker=null;jobFinished(params,again);}
            });
        },"svyazka-daily");
        worker.start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters params){
        if(worker!=null)worker.interrupt();
        worker=null;return true;
    }
}
